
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

    $("refreshAttendanceButton")?.addEventListener(
        "click",
        loadAttendance
    );

    $("lectureLoginButton")?.addEventListener(
        "click",
        loginToLecture
    );

    $("lectureLogoutButton")?.addEventListener(
        "click",
        logoutFromLecture
    );

    $("logoutButton")?.addEventListener(
        "click",
        logout
    );

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    await initializePage();

});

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

        $("internName").textContent =
            currentIntern.full_name || "Intern";

        const initial = (
            currentIntern.full_name || "I"
        ).charAt(0).toUpperCase();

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
    const tbody = $("attendanceTableBody");

    if (refreshButton) {
        refreshButton.disabled = true;
    }

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center py-4">
                    Loading attendance...
                </td>
            </tr>
        `;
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

    } catch (error) {

        console.error("LOAD ATTENDANCE ERROR:", error);

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6"
                        class="text-center text-danger py-4">
                        Unable to load attendance.
                    </td>
                </tr>
            `;
        }

        showMessage(error.message, "danger");

    } finally {

        if (refreshButton) {
            refreshButton.disabled = false;
        }

    }

}

// ==========================================
// LECTURE LOGIN
// ==========================================

async function loginToLecture() {

    if (!currentIntern || activeSession) {
        return;
    }

    const button = $("lectureLoginButton");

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
            <i class="bi bi-box-arrow-in-right me-1"></i>
            Login
        `;

        updateLectureStatus();

    }

}

// ==========================================
// LECTURE LOGOUT
// ==========================================

async function logoutFromLecture() {

    if (!currentIntern || !activeSession) {
        return;
    }

    const confirmed = window.confirm(
        "Are you sure you want to logout from this lecture?"
    );

    if (!confirmed) return;

    const button = $("lectureLogoutButton");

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
            <i class="bi bi-box-arrow-right me-1"></i>
            Logout
        `;

        updateLectureStatus();

    }

}

// ==========================================
// UPDATE LECTURE STATUS
// ==========================================

function updateLectureStatus() {

    const loginButton = $("lectureLoginButton");
    const logoutButton = $("lectureLogoutButton");
    const status = $("lectureStatus");
    const timer = $("lectureTimer");

    if (!loginButton || !logoutButton || !status) {
        return;
    }

    if (activeSession) {

        loginButton.disabled = true;
        logoutButton.disabled = false;

        status.textContent = "Lecture Active — You are Logged In";
        status.className = "lecture-status active";

        startTimer();

    } else {

        loginButton.disabled = false;
        logoutButton.disabled = true;

        status.textContent = "You are currently Logged Out";
        status.className = "lecture-status inactive";

        stopTimer();

        if (timer) {
            timer.textContent = "";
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

    const totalSeconds = Math.floor(
        elapsed / 1000
    );

    const hours = Math.floor(
        totalSeconds / 3600
    );

    const minutes = Math.floor(
        (totalSeconds % 3600) / 60
    );

    const seconds = totalSeconds % 60;

    $("lectureTimer").textContent =
        `Lecture Duration: ${hours}h ${minutes}m ${seconds}s`;

}

// ==========================================
// RENDER ATTENDANCE REPORT
// ==========================================

function renderAttendance() {

    const tbody = $("attendanceTableBody");

    if (!tbody) return;

    if (!allAttendance.length) {

        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center py-5">
                    <div class="attendance-empty">
                        <i class="bi bi-calendar-x fs-2 d-block mb-2"></i>
                        No lecture attendance records found.
                    </div>
                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = allAttendance.map(
        (item, index) => {

            const isCompleted = Boolean(item.logout_at);

            const duration = calculateDuration(
                item.login_at,
                item.logout_at
            );

            return `
                <tr>

                    <td>${index + 1}</td>

                    <td>
                        ${formatDate(item.login_at)}
                    </td>

                    <td>
                        ${formatTime(item.login_at)}
                    </td>

                    <td>
                        ${
                            item.logout_at
                                ? formatTime(item.logout_at)
                                : '<span class="text-warning">Not Logged Out</span>'
                        }
                    </td>

                    <td>
                        ${duration}
                    </td>

                    <td>
                        <span class="attendance-badge ${
                            isCompleted
                                ? "completed"
                                : "incomplete"
                        }">
                            ${isCompleted ? "Completed" : "Incomplete"}
                        </span>
                    </td>

                </tr>
            `;

        }
    ).join("");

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

    const minutes = Math.floor(
        (seconds % 3600) / 60
    );

    const remainingSeconds = seconds % 60;

    return `${hours}h ${minutes}m ${remainingSeconds}s`;

}
