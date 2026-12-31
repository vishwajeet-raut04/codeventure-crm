
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM - DAILY + LECTURE ATTENDANCE
// TIMEZONE: ASIA/KOLKATA
// ==========================================

const $ = (id) => document.getElementById(id);

const TIME_ZONE = "Asia/Kolkata";
const AUTO_REFRESH_TIME = 10000;

let currentAdmin = null;
let allAttendance = [];
let allInterns = [];
let allHolidays = [];

let refreshInterval = null;
let isLoading = false;

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", async () => {
    $("refreshAttendanceButton")?.addEventListener("click", () => loadAttendance(true));

    $("attendanceDateFilter")?.addEventListener("change", renderAttendance);
    $("attendanceStatusFilter")?.addEventListener("change", renderAttendance);
    $("attendanceSearch")?.addEventListener("input", renderAttendance);
    $("clearAttendanceFilters")?.addEventListener("click", clearFilters);
    $("logoutButton")?.addEventListener("click", logout);

    $("menuToggle")?.addEventListener("click", () => {
        document.querySelector(".sidebar")?.classList.toggle("open");
    });

    await initializePage();
});

async function initializePage() {
    try {
        currentAdmin = await getCurrentProfile();

        if (!currentAdmin) {
            window.location.replace("../login.html");
            return;
        }

        if (currentAdmin.role !== "admin" || !currentAdmin.is_active) {
            window.location.replace("../intern-dashboard.html");
            return;
        }

        await loadAttendance();

        refreshInterval = setInterval(() => {
            loadAttendance();
        }, AUTO_REFRESH_TIME);

    } catch (error) {
        console.error("ATTENDANCE INIT ERROR:", error);
        showMessage(error.message || "Unable to initialize attendance.", "danger");
    }
}

// ==========================================
// INDIA DATE HELPERS
// ==========================================

function getISTDate(value = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(value);

    const get = (type) => parts.find(p => p.type === type)?.value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

function getISTDateFromTimestamp(timestamp) {
    if (!timestamp) return "";

    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "";

    return getISTDate(date);
}

function parseDateParts(dateString) {
    const [year, month, day] = dateString.split("-").map(Number);
    return { year, month, day };
}

function addDays(dateString, amount) {
    const { year, month, day } = parseDateParts(dateString);
    const date = new Date(Date.UTC(year, month - 1, day + amount));

    return [
        date.getUTCFullYear(),
        String(date.getUTCMonth() + 1).padStart(2, "0"),
        String(date.getUTCDate()).padStart(2, "0")
    ].join("-");
}

function getDayOfWeek(dateString) {
    const { year, month, day } = parseDateParts(dateString);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function formatDateOnly(dateString) {
    if (!dateString) return "-";

    const { year, month, day } = parseDateParts(dateString);

    return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "UTC"
    }).format(new Date(Date.UTC(year, month - 1, day)));
}

function formatDate(timestamp) {
    if (!timestamp) return "-";

    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: TIME_ZONE
    }).format(date);
}

function formatTime(timestamp) {
    if (!timestamp) return "-";

    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return "-";

    return new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
        timeZone: TIME_ZONE
    }).format(date);
}

// ==========================================
// LOAD ALL REQUIRED DATA
// ==========================================

async function loadAttendance(showStatus = false) {
    if (isLoading) return;

    isLoading = true;

    const refreshButton = $("refreshAttendanceButton");

    if (showStatus && refreshButton) {
        refreshButton.disabled = true;
        refreshButton.innerHTML = `
            <span class="spinner-border spinner-border-sm me-1"></span>
            Refreshing...
        `;
    }

    try {
        const [internResult, holidayResult, attendanceResult] = await Promise.all([
            supabase
                .from("profiles")
                .select("id, full_name, login_id")
                .eq("role", "intern")
                .eq("is_active", true)
                .order("full_name"),

            supabase
                .from("company_holidays")
                .select("holiday_date, title, day_type"),

            supabase
                .from("lecture_attendance")
                .select("id, intern_id, login_at, logout_at, created_at")
                .order("login_at", { ascending: false })
        ]);

        if (internResult.error) throw internResult.error;
        if (holidayResult.error) throw holidayResult.error;
        if (attendanceResult.error) throw attendanceResult.error;

        allInterns = internResult.data || [];
        allHolidays = holidayResult.data || [];

        const internIds = allInterns.map(intern => intern.id);

        const { data: details, error: detailsError } = internIds.length
            ? await supabase
                .from("intern_details")
                .select("id, joining_date")
                .in("id", internIds)
            : { data: [], error: null };

        if (detailsError) throw detailsError;

        const joiningMap = new Map(
            (details || []).map(item => [item.id, item.joining_date])
        );

        allInterns = allInterns.map(intern => ({
            ...intern,
            joining_date: joiningMap.get(intern.id) || null
        }));

        const profileMap = new Map(
            allInterns.map(intern => [intern.id, intern])
        );

        allAttendance = (attendanceResult.data || []).map(record => ({
            ...record,
            intern: profileMap.get(record.intern_id) || null
        }));

        updateStatistics();
        renderDailyAttendance();
        renderAttendance();

        if (showStatus) {
            showMessage("Attendance records refreshed successfully.", "success");
        }

    } catch (error) {
        console.error("LOAD ATTENDANCE ERROR:", error);

        showMessage(
            error.message || "Unable to load attendance records.",
            "danger"
        );

        $("attendanceTableBody").innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-danger py-4">
                    Unable to load lecture attendance records.
                </td>
            </tr>
        `;

        $("dailyAttendanceTableBody").innerHTML = `
            <tr>
                <td colspan="9" class="text-center text-danger py-4">
                    Unable to load daily attendance.
                </td>
            </tr>
        `;

    } finally {
        isLoading = false;

        if (showStatus && refreshButton) {
            refreshButton.disabled = false;
            refreshButton.innerHTML = `
                <i class="bi bi-arrow-clockwise me-1"></i>Refresh
            `;
        }
    }
}

// ==========================================
// HOLIDAY / WORKING DAY DECISION
// ==========================================

function getDayType(dateString) {
    const override = allHolidays.find(item => item.holiday_date === dateString);

    // Admin override has priority over Saturday / Sunday.
    if (override) {
        return override.day_type;
    }

    const day = getDayOfWeek(dateString);

    // Sunday = 0, Saturday = 6
    if (day === 0 || day === 6) {
        return "holiday";
    }

    return "working_day";
}

// ==========================================
// BUILD DAILY PRESENT MAP
// One or more sessions = one Present per day
// ==========================================

function getInternPresentDates(internId, joiningDate, today) {
    const dates = new Set();

    allAttendance.forEach(record => {
        if (record.intern_id !== internId || !record.login_at) return;

        const date = getISTDateFromTimestamp(record.login_at);

        if (
            date &&
            date >= joiningDate &&
            date <= today
        ) {
            dates.add(date);
        }
    });

    return dates;
}

// ==========================================
// DAILY ATTENDANCE CALCULATION
// Absent is counted only up to yesterday.
// ==========================================

function calculateInternDailyAttendance(intern) {
    const today = getISTDate();

    if (!intern.joining_date) {
        return {
            joiningDate: null,
            present: 0,
            absent: 0,
            holidays: 0,
            workingDays: 0,
            percentage: 0,
            todayStatus: "missing"
        };
    }

    const joiningDate = intern.joining_date;

    if (joiningDate > today) {
        return {
            joiningDate,
            present: 0,
            absent: 0,
            holidays: 0,
            workingDays: 0,
            percentage: 0,
            todayStatus: "not_started"
        };
    }

    const presentDates = getInternPresentDates(
        intern.id,
        joiningDate,
        today
    );

    let present = 0;
    let absent = 0;
    let holidays = 0;

    // Count completed days only, up to yesterday.
    let date = joiningDate;

    while (date < today) {
        const dayType = getDayType(date);

        if (dayType === "holiday") {
            holidays++;
        } else if (presentDates.has(date)) {
            present++;
        } else {
            absent++;
        }

        date = addDays(date, 1);
    }

    // Today's status is separate; today is never counted Absent.
    let todayStatus;

    if (getDayType(today) === "holiday") {
        todayStatus = "holiday";
    } else if (presentDates.has(today)) {
        todayStatus = "present";
    } else {
        todayStatus = "pending";
    }

    const workingDays = present + absent;

    const percentage = workingDays > 0
        ? (present / workingDays) * 100
        : 0;

    return {
        joiningDate,
        present,
        absent,
        holidays,
        workingDays,
        percentage,
        todayStatus
    };
}

// ==========================================
// RENDER DAILY ATTENDANCE TABLE
// ==========================================

function renderDailyAttendance() {
    const tbody = $("dailyAttendanceTableBody");
    if (!tbody) return;

    const today = getISTDate();

    let todayPresent = 0;
    let todayAbsent = 0;
    let todayHoliday = 0;
    let todayPending = 0;

    if (!allInterns.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="text-center text-muted py-4">
                    No active interns found.
                </td>
            </tr>
        `;

        updateDailyTodayStats(0, 0, 0, 0);
        return;
    }

    const rows = allInterns.map((intern, index) => {
        const stats = calculateInternDailyAttendance(intern);

        if (stats.todayStatus === "present") todayPresent++;
        else if (stats.todayStatus === "holiday") todayHoliday++;
        else if (stats.todayStatus === "pending") todayPending++;

        // Today's Absent is deliberately not counted before day end.
        const todayIsWorkingDay = getDayType(today) === "working_day";

        if (
            todayIsWorkingDay &&
            stats.todayStatus === "pending" &&
            getISTDate() > today
        ) {
            todayAbsent++;
        }

        let todayBadge = "";

        if (stats.todayStatus === "present") {
            todayBadge = '<span class="status-badge daily-present">Present</span>';
        } else if (stats.todayStatus === "holiday") {
            todayBadge = '<span class="status-badge daily-holiday">Holiday</span>';
        } else if (stats.todayStatus === "pending") {
            todayBadge = '<span class="status-badge daily-pending">Pending</span>';
        } else if (stats.todayStatus === "missing") {
            todayBadge = '<span class="badge bg-secondary">Joining Date Missing</span>';
        } else {
            todayBadge = '<span class="badge bg-secondary">Not Joined</span>';
        }

        const name = escapeHTML(intern.full_name || "Unknown Intern");
        const loginId = escapeHTML(intern.login_id || "");

        if (!stats.joiningDate) {
            return `
                <tr>
                    <td>${index + 1}</td>
                    <td><strong>${name}</strong><br><small class="text-muted">${loginId}</small></td>
                    <td><span class="text-danger">Not Set</span></td>
                    <td colspan="5" class="text-muted">Joining date required</td>
                    <td>${todayBadge}</td>
                </tr>
            `;
        }

        return `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <strong>${name}</strong><br>
                    <small class="text-muted">${loginId}</small>
                </td>
                <td>${formatDateOnly(stats.joiningDate)}</td>
                <td><span class="status-badge daily-present">${stats.present}</span></td>
                <td><span class="status-badge daily-absent">${stats.absent}</span></td>
                <td><span class="status-badge daily-holiday">${stats.holidays}</span></td>
                <td class="fw-semibold">${stats.workingDays}</td>
                <td>
                    <div class="daily-percent">
                        ${stats.percentage.toFixed(1)}%
                    </div>
                    <div class="progress mt-1" style="height:6px;min-width:80px">
                        <div class="progress-bar bg-success"
                             style="width:${Math.min(stats.percentage, 100)}%">
                        </div>
                    </div>
                </td>
                <td>${todayBadge}</td>
            </tr>
        `;
    });

    tbody.innerHTML = rows.join("");

    updateDailyTodayStats(
        todayPresent,
        todayAbsent,
        todayHoliday,
        todayPending
    );

    const message = $("dailyAttendanceMessage");

    if (message) {
        message.textContent =
            `Report calculated through yesterday (${formatDateOnly(addDays(today, -1))}). Today's status is shown separately.`;
    }
}

function updateDailyTodayStats(present, absent, holiday, pending) {
    $("dailyTodayPresent").textContent = present;
    $("dailyTodayAbsent").textContent = absent;
    $("dailyTodayHoliday").textContent = holiday;
    $("dailyTodayPending").textContent = pending;
}

// ==========================================
// SESSION STATUS
// ==========================================

function getSessionStatus(record) {
    if (!record.logout_at) return "active";

    const loginDate = new Date(record.login_at);
    const logoutDate = new Date(record.logout_at);

    if (
        !Number.isNaN(loginDate.getTime()) &&
        !Number.isNaN(logoutDate.getTime()) &&
        logoutDate >= loginDate
    ) {
        return "completed";
    }

    return "incomplete";
}

// ==========================================
// SESSION STATISTICS
// ==========================================

function updateStatistics() {
    const today = getISTDate();

    const active = allAttendance.filter(
        record => getSessionStatus(record) === "active"
    ).length;

    const completed = allAttendance.filter(
        record => getSessionStatus(record) === "completed"
    ).length;

    const todaySessions = allAttendance.filter(
        record => getISTDateFromTimestamp(record.login_at) === today
    ).length;

    $("totalAttendance").textContent = allAttendance.length;
    $("activeCount").textContent = active;
    $("completedCount").textContent = completed;
    $("todayCount").textContent = todaySessions;
}

// ==========================================
// SESSION DURATION
// ==========================================

function calculateDuration(loginAt, logoutAt) {
    if (!loginAt) return "-";

    const start = new Date(loginAt).getTime();
    const end = logoutAt ? new Date(logoutAt).getTime() : Date.now();

    if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        end < start
    ) {
        return "-";
    }

    const totalSeconds = Math.floor((end - start) / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return `${hours}h ${minutes}m ${seconds}s`;
}

// ==========================================
// SESSION STATUS BADGE
// ==========================================

function getStatusBadge(status) {
    const config = {
        active: { label: "Active", className: "status-active" },
        completed: { label: "Completed", className: "status-completed" },
        incomplete: { label: "Incomplete", className: "status-incomplete" }
    };

    const item = config[status] || config.incomplete;

    return `
        <span class="status-badge ${item.className}">
            ${item.label}
        </span>
    `;
}

// ==========================================
// RENDER LECTURE SESSION TABLE
// ==========================================

function renderAttendance() {
    const tbody = $("attendanceTableBody");
    if (!tbody) return;

    const dateFilter = $("attendanceDateFilter")?.value || "";
    const statusFilter = $("attendanceStatusFilter")?.value || "";
    const search = ($("attendanceSearch")?.value || "").toLowerCase().trim();

    const filtered = allAttendance.filter(record => {
        const internName = record.intern?.full_name || "Intern";
        const loginId = record.intern?.login_id || "";
        const recordDate = getISTDateFromTimestamp(record.login_at);
        const status = getSessionStatus(record);

        return (
            (!dateFilter || recordDate === dateFilter) &&
            (!statusFilter || status === statusFilter) &&
            (
                internName.toLowerCase().includes(search) ||
                loginId.toLowerCase().includes(search)
            )
        );
    });

    if (!filtered.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-muted py-4">
                    <i class="bi bi-calendar-x fs-3 d-block mb-2"></i>
                    No lecture attendance records found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map((record, index) => {
        const status = getSessionStatus(record);
        const internName = escapeHTML(record.intern?.full_name || "Unknown Intern");
        const loginId = escapeHTML(record.intern?.login_id || "");

        return `
            <tr>
                <td>${index + 1}</td>
                <td>
                    <strong>${internName}</strong><br>
                    <small class="text-muted">${loginId}</small>
                </td>
                <td>${formatDate(record.login_at)}</td>
                <td>
                    <span class="text-success fw-semibold">
                        <i class="bi bi-box-arrow-in-right me-1"></i>
                        ${formatTime(record.login_at)}
                    </span>
                </td>
                <td>
                    ${
                        record.logout_at
                            ? `<span class="text-danger fw-semibold">
                                <i class="bi bi-box-arrow-right me-1"></i>
                                ${formatTime(record.logout_at)}
                               </span>`
                            : '<span class="text-muted">Not logged out</span>'
                    }
                </td>
                <td class="fw-semibold">
                    ${calculateDuration(record.login_at, record.logout_at)}
                </td>
                <td>${getStatusBadge(status)}</td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// FILTERS
// ==========================================

function clearFilters() {
    $("attendanceDateFilter").value = "";
    $("attendanceStatusFilter").value = "";
    $("attendanceSearch").value = "";
    renderAttendance();
}

// ==========================================
// MESSAGES
// ==========================================

function showMessage(message, type = "info") {
    const element = $("attendanceMessage");
    if (!element) return;

    element.textContent = message;
    element.className = `small mt-3 mb-0 text-${type}`;
}

// ==========================================
// HTML ESCAPE
// ==========================================

function escapeHTML(value) {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML;
}

// ==========================================
// CLEANUP
// ==========================================

window.addEventListener("beforeunload", () => {
    if (refreshInterval) clearInterval(refreshInterval);
});
