
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM
// INTERN LECTURE ATTENDANCE
// LOGIN / LOGOUT SYSTEM
// ==========================================

const $ = (id) => document.getElementById(id);

let currentIntern = null;
let allAttendance = [];
let activeSession = null;
let timerInterval = null;

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", async () => {

    $("refreshAttendanceButton")?.addEventListener("click", loadAttendance);

    $("loginLectureButton")?.addEventListener("click", loginToLecture);

    $("logoutLectureButton")?.addEventListener("click", logoutFromLecture);

    $("logoutButton")?.addEventListener("click", logout);

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    $("attendanceDateFilter")?.addEventListener("change", renderAttendance);

    $("attendanceStatusFilter")?.addEventListener("change", renderAttendance);

    $("clearAttendanceFilters")?.addEventListener("click", clearFilters);

    setupStatusFilter();

    await initializePage();

});

// ==========================================
// STATUS FILTER
// ==========================================

function setupStatusFilter() {

    const filter = $("attendanceStatusFilter");

    if (!filter) return;

    filter.innerHTML = `
        <option value="">All Status</option>
        <option value="completed">Completed</option>
        <option value="incomplete">Incomplete</option>
    `;

}

// ==========================================
// AUTHENTICATION
// ==========================================

async function initializePage() {

    try {

        currentIntern = await getCurrentProfile();

        if (
            !currentIntern ||
            currentIntern.role !== "intern" ||
            !currentIntern.is_active
        ) {
            window.location.replace("../login.html");
            return;
        }

        const name = currentIntern.full_name || "Intern";
        const initial = name.charAt(0).toUpperCase();

        if ($("internName")) {
            $("internName").textContent = name;
        }

        if ($("internAvatar")) {
            $("internAvatar").textContent = initial;
        }

        if ($("topbarAvatar")) {
            $("topbarAvatar").textContent = initial;
        }

        await loadAttendance();

    } catch (error) {

        console.error("INITIALIZATION ERROR:", error);

        showMessage(
            error.message || "Unable to initialize attendance.",
            "danger"
        );

    }

}

// ==========================================
// MESSAGE
// ==========================================

function showMessage(message, type = "info") {

    const messageBox = $("attendanceMessage");

    if (!messageBox) return;

    const alert = document.createElement("div");

    alert.className = `alert alert-${type} alert-dismissible fade show`;

    const text = document.createElement("span");
    text.textContent = message;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "btn-close";
    close.setAttribute("data-bs-dismiss", "alert");

    alert.append(text, close);

    messageBox.replaceChildren(alert);

}

// ==========================================
// LOAD ATTENDANCE
// ==========================================

async function loadAttendance() {

    if (!currentIntern) return;

    const refreshButton = $("refreshAttendanceButton");
    const loading = $("attendanceLoading");
    const tbody = $("attendanceTableBody");

    if (refreshButton) refreshButton.disabled = true;

    if (loading) loading.classList.remove("d-none");

    if (tbody) {
        tbody.innerHTML = "";
    }

    try {

        const { data, error } = await supabase
            .from("lecture_attendance")
            .select(`
                id,
                intern_id,
                login_at,
                logout_at,
                created_at
            `)
            .eq("intern_id", currentIntern.id)
            .order("login_at", {
                ascending: false
            });

        if (error) throw error;

        allAttendance = data || [];

        activeSession = allAttendance.find(
            item => !item.logout_at
        ) || null;

        renderAttendance();
        updateLectureStatus();
        updateStatistics();

    } catch (error) {

        console.error("LOAD ATTENDANCE ERROR:", error);

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-danger py-4">
                        Unable to load attendance records.
                    </td>
                </tr>
            `;
        }

        showMessage(
            error.message || "Unable to load attendance.",
            "danger"
        );

    } finally {

        if (loading) loading.classList.add("d-none");

        if (refreshButton) refreshButton.disabled = false;

    }

}

// ==========================================
// LECTURE LOGIN
// ==========================================

async function loginToLecture() {

    if (!currentIntern || activeSession) return;

    const button = $("loginLectureButton");

    if (!button) return;

    button.disabled = true;

    button.innerHTML = `
        <span class="spinner-border spinner-border-sm me-1"></span>
        Logging in...
    `;

    try {

        const { data, error } = await supabase
            .from("lecture_attendance")
            .insert({
                intern_id: currentIntern.id
            })
            .select(`
                id,
                intern_id,
                login_at,
                logout_at,
                created_at
            `)
            .single();

        if (error) {

            if (error.code === "23505") {
                throw new Error(
                    "You already have an active lecture session."
                );
            }

            throw error;
        }

        activeSession = data;

        allAttendance.unshift(data);

        renderAttendance();
        updateLectureStatus();
        updateStatistics();

        showMessage(
            "Lecture Login successful! Your login time has been saved.",
            "success"
        );

    } catch (error) {

        console.error("LECTURE LOGIN ERROR:", error);

        showMessage(
            error.message || "Unable to login to lecture.",
            "danger"
        );

        await loadAttendance();

    } finally {

        button.innerHTML = `
            <i class="bi bi-box-arrow-in-right me-2"></i>
            Login to Lecture
        `;

        updateLectureStatus();

    }

}

// ==========================================
// LECTURE LOGOUT
// ==========================================

async function logoutFromLecture() {

    if (!currentIntern || !activeSession) return;

    const confirmed = window.confirm(
        "Are you sure you want to logout from this lecture?"
    );

    if (!confirmed) return;

    const button = $("logoutLectureButton");

    if (!button) return;

    button.disabled = true;

    button.innerHTML = `
        <span class="spinner-border spinner-border-sm me-1"></span>
        Logging out...
    `;

    try {

        const logoutTime = new Date().toISOString();

        const { data, error } = await supabase
            .from("lecture_attendance")
            .update({
                logout_at: logoutTime
            })
            .eq("id", activeSession.id)
            .eq("intern_id", currentIntern.id)
            .is("logout_at", null)
            .select(`
                id,
                intern_id,
                login_at,
                logout_at,
                created_at
            `)
            .single();

        if (error) throw error;

        allAttendance = allAttendance.map(item =>
            item.id === data.id ? data : item
        );

        activeSession = null;

        renderAttendance();
        updateLectureStatus();
        updateStatistics();

        showMessage(
            "Lecture Logout successful! Your attendance has been saved.",
            "success"
        );

    } catch (error) {

        console.error("LECTURE LOGOUT ERROR:", error);

        showMessage(
            error.message || "Unable to logout from lecture.",
            "danger"
        );

        await loadAttendance();

    } finally {

        button.innerHTML = `
            <i class="bi bi-box-arrow-right me-2"></i>
            Logout from Lecture
        `;

        updateLectureStatus();

    }

}

// ==========================================
// UPDATE LECTURE STATUS
// ==========================================

function updateLectureStatus() {

    const loginButton = $("loginLectureButton");
    const logoutButton = $("logoutLectureButton");
    const status = $("sessionStatusText");
    const timer = $("sessionTimer");
    const info = $("sessionTimeInfo");

    if (!loginButton || !logoutButton || !status) return;

    if (activeSession) {

        loginButton.disabled = true;
        logoutButton.disabled = false;

        status.textContent = "Lecture Active — You are Logged In";

        if (info) {
            info.textContent =
                "Started at " + formatTime(activeSession.login_at);
        }

        startTimer();

    } else {

        loginButton.disabled = false;
        logoutButton.disabled = true;

        status.textContent = "No Active Session";

        if (info) {
            info.textContent = "No active lecture session";
        }

        stopTimer();

        if (timer) {
            timer.textContent = "00:00:00";
        }

    }

}

// ==========================================
// LIVE TIMER
// ==========================================

function startTimer() {

    stopTimer();

    updateTimer();

    timerInterval = setInterval(updateTimer, 1000);

}

function stopTimer() {

    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }

}

function updateTimer() {

    if (!activeSession) return;

    const startTime = new Date(
        activeSession.login_at
    ).getTime();

    const elapsed = Math.max(
        0,
        Date.now() - startTime
    );

    const totalSeconds = Math.floor(elapsed / 1000);

    const hours = Math.floor(totalSeconds / 3600);

    const minutes = Math.floor((totalSeconds % 3600) / 60);

    const seconds = totalSeconds % 60;

    const timer = $("sessionTimer");

    if (timer) {
        timer.textContent =
            `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    }

}

function pad(value) {
    return String(value).padStart(2, "0");
}

// ==========================================
// STATISTICS
// ==========================================

function updateStatistics() {

    const total = allAttendance.length;

    const completed = allAttendance.filter(
        item => Boolean(item.logout_at)
    ).length;

    const incomplete = allAttendance.filter(
        item => !item.logout_at
    ).length;

    if ($("totalAttendance")) {
        $("totalAttendance").textContent = total;
    }

    if ($("presentCount")) {
        $("presentCount").textContent = completed;
    }

    if ($("absentCount")) {
        $("absentCount").textContent = incomplete;
    }

    if ($("leaveCount")) {
        $("leaveCount").textContent = 0;
    }

}

// ==========================================
// RENDER ATTENDANCE HISTORY
// ==========================================

function renderAttendance() {

    const tbody = $("attendanceTableBody");
    const wrapper = $("attendanceTableWrapper");
    const empty = $("emptyAttendance");

    if (!tbody) return;

    const dateFilter = $("attendanceDateFilter")?.value || "";
    const statusFilter = $("attendanceStatusFilter")?.value || "";

    let filtered = [...allAttendance];

    if (dateFilter) {

        filtered = filtered.filter(item =>
            getLocalDateKey(item.login_at) === dateFilter
        );

    }

    if (statusFilter) {

        filtered = filtered.filter(item => {

            const status = item.logout_at
                ? "completed"
                : "incomplete";

            return status === statusFilter;

        });

    }

    if (!filtered.length) {

        tbody.innerHTML = "";

        wrapper?.classList.add("d-none");
        empty?.classList.remove("d-none");

        return;

    }

    wrapper?.classList.remove("d-none");
    empty?.classList.add("d-none");

    tbody.innerHTML = filtered.map(item => {

        const completed = Boolean(item.logout_at);

        const statusText = completed ? "Completed" : "Incomplete";

        const statusClass = completed
            ? "status-present"
            : "status-leave";

        const duration = calculateDuration(
            item.login_at,
            item.logout_at
        );

        return `
            <tr>

                <td>${formatDate(item.login_at)}</td>

                <td>
                    <span class="status-badge ${statusClass}">
                        ${statusText}
                    </span>
                </td>

                <td>${formatTime(item.login_at)}</td>

                <td>
                    ${
                        item.logout_at
                            ? formatTime(item.logout_at)
                            : '<span class="text-warning">Not Logged Out</span>'
                    }
                </td>

                <td>${duration}</td>

                <td>
                    ${completed ? "Completed" : "Session Active"}
                </td>

            </tr>
        `;

    }).join("");

}

// ==========================================
// CLEAR FILTERS
// ==========================================

function clearFilters() {

    if ($("attendanceDateFilter")) {
        $("attendanceDateFilter").value = "";
    }

    if ($("attendanceStatusFilter")) {
        $("attendanceStatusFilter").value = "";
    }

    renderAttendance();

}

// ==========================================
// DATE FORMAT
// ==========================================

function formatDate(value) {

    if (!value) return "-";

    return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(new Date(value));

}

function getLocalDateKey(value) {

    if (!value) return "";

    const date = new Date(value);

    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());

    return `${year}-${month}-${day}`;

}

// ==========================================
// TIME FORMAT
// ==========================================

function formatTime(value) {

    if (!value) return "-";

    return new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
    }).format(new Date(value));

}

// ==========================================
// DURATION CALCULATION
// ==========================================

function calculateDuration(loginAt, logoutAt) {

    if (!loginAt) return "-";

    const start = new Date(loginAt).getTime();

    const end = logoutAt
        ? new Date(logoutAt).getTime()
        : Date.now();

    const seconds = Math.max(
        0,
        Math.floor((end - start) / 1000)
    );

    const hours = Math.floor(seconds / 3600);

    const minutes = Math.floor((seconds % 3600) / 60);

    const remainingSeconds = seconds % 60;

    return `${hours}h ${minutes}m ${remainingSeconds}s`;

}
