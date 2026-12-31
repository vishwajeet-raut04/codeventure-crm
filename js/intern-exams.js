
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

let currentIntern = null;
let assignedExams = [];
let myAttempts = [];

const examList = document.getElementById("examList");
const resultsBody = document.getElementById("myExamResults");
const examMessage = document.getElementById("examMessage");

const assignedExamCount = document.getElementById("assignedExamCount");
const upcomingExamCount = document.getElementById("upcomingExamCount");
const completedExamCount = document.getElementById("completedExamCount");

const refreshButton = document.getElementById("refreshExamsButton");

let instructionsModal = null;

document.addEventListener("DOMContentLoaded", initializePage);

// ==========================================
// INITIALIZE PAGE
// ==========================================

async function initializePage() {
    try {
        const profile = await getCurrentProfile();

        if (!profile) {
            window.location.href = "../index.html";
            return;
        }

        currentIntern = profile;

        updateInternProfile();
        initializeSidebar();

        const modalElement = document.getElementById("examInstructionsModal");

        if (modalElement && window.bootstrap) {
            instructionsModal = new bootstrap.Modal(modalElement);
        }

        refreshButton?.addEventListener("click", loadExamData);

        await loadExamData();

    } catch (error) {
        logDatabaseError("Initialization", error);
        showMessage("Unable to initialize exam page.", "danger");
    }
}

// ==========================================
// ERROR LOGGER
// ==========================================

function logDatabaseError(section, error) {
    console.error(`❌ ${section} Error:`, {
        message: error?.message,
        details: error?.details,
        hint: error?.hint,
        code: error?.code,
        fullError: error
    });
}

// ==========================================
// INTERN PROFILE
// ==========================================

function updateInternProfile() {
    const name = currentIntern.full_name || currentIntern.login_id || "Intern";
    const initial = name.charAt(0).toUpperCase();

    const nameElement = document.getElementById("internName");
    const avatar = document.getElementById("internAvatar");
    const topbarAvatar = document.getElementById("topbarAvatar");

    if (nameElement) nameElement.textContent = name;
    if (avatar) avatar.textContent = initial;
    if (topbarAvatar) topbarAvatar.textContent = initial;
}

// ==========================================
// SIDEBAR AND LOGOUT
// ==========================================

function initializeSidebar() {
    const menuToggle = document.getElementById("menuToggle");
    const sidebar = document.getElementById("sidebar");
    const logoutButton = document.getElementById("logoutButton");

    menuToggle?.addEventListener("click", () => {
        sidebar?.classList.toggle("open");
    });

    logoutButton?.addEventListener("click", async () => {
        await logout();
        window.location.href = "../index.html";
    });
}

// ==========================================
// LOAD EXAMS AND RESULTS
// ==========================================

async function loadExamData() {
    if (!currentIntern) return;

    setLoading();
    hideMessage();

    if (refreshButton) {
        refreshButton.disabled = true;
    }

    try {
        // STEP 1: FETCH ASSIGNMENTS

        const { data: assignments, error: assignmentError } = await supabase
            .from("exam_assignments")
            .select("exam_id, status")
            .eq("intern_id", currentIntern.id);

        if (assignmentError) {
            logDatabaseError("Exam Assignments", assignmentError);
            throw assignmentError;
        }

        const examIds = [...new Set(
            (assignments || [])
                .map(item => item.exam_id)
                .filter(Boolean)
        )];

        // No assigned exams

        if (examIds.length === 0) {
            assignedExams = [];
            myAttempts = [];

            updateStatistics();
            renderExams();
            renderResults();

            return;
        }

        // STEP 2: FETCH PUBLISHED EXAMS

        const { data: exams, error: examError } = await supabase
            .from("exams")
            .select(`
                id,
                title,
                description,
                exam_type,
                duration_minutes,
                total_marks,
                negative_marks,
                start_time,
                end_time,
                status
            `)
            .in("id", examIds)
            .eq("status", "published");

        if (examError) {
            logDatabaseError("Published Exams", examError);
            throw examError;
        }

        assignedExams = exams || [];

        // STEP 3: FETCH INTERN ATTEMPTS
        // Use started_at instead of created_at.

        const { data: attempts, error: attemptError } = await supabase
            .from("exam_attempts")
            .select(`
                id,
                exam_id,
                attempt_number,
                started_at,
                submitted_at,
                status,
                obtained_marks,
                total_marks,
                percentage,
                feedback
            `)
            .eq("intern_id", currentIntern.id)
            .order("started_at", { ascending: false });

        if (attemptError) {
            logDatabaseError("Exam Attempts", attemptError);
            throw attemptError;
        }

        myAttempts = attempts || [];

        // STEP 4: UPDATE PAGE

        updateStatistics();
        renderExams();
        renderResults();

    } catch (error) {
        logDatabaseError("Load Exam Data", error);

        showMessage(
            error.message || "Unable to load exams. Please try again.",
            "danger"
        );

        if (examList) {
            examList.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-exclamation-circle"></i>
                    <h6 class="mt-2">Unable to load exams</h6>
                    <p class="small mb-0">
                        Please refresh the page.
                    </p>
                </div>
            `;
        }

    } finally {
        if (refreshButton) {
            refreshButton.disabled = false;
        }
    }
}

// ==========================================
// STATISTICS
// ==========================================

function updateStatistics() {
    const now = new Date();

    const completedIds = new Set(
        myAttempts
            .filter(attempt => attempt.submitted_at)
            .map(attempt => attempt.exam_id)
    );

    const upcoming = assignedExams.filter(exam => {
        if (!exam.start_time) return false;

        return new Date(exam.start_time) > now &&
            !completedIds.has(exam.id);
    });

    if (assignedExamCount) {
        assignedExamCount.textContent = assignedExams.length;
    }

    if (upcomingExamCount) {
        upcomingExamCount.textContent = upcoming.length;
    }

    if (completedExamCount) {
        completedExamCount.textContent = completedIds.size;
    }
}

// ==========================================
// EXAM STATUS
// ==========================================

function getExamStatus(exam) {
    const now = new Date();

    const attempts = myAttempts.filter(
        attempt => attempt.exam_id === exam.id
    );

    if (attempts.some(attempt => attempt.submitted_at)) {
        return {
            label: "Completed",
            className: "status-completed",
            type: "completed"
        };
    }

    if (exam.start_time && now < new Date(exam.start_time)) {
        return {
            label: "Upcoming",
            className: "status-upcoming",
            type: "upcoming"
        };
    }

    if (exam.end_time && now > new Date(exam.end_time)) {
        return {
            label: "Closed",
            className: "status-closed",
            type: "closed"
        };
    }

    return {
        label: "Available",
        className: "status-available",
        type: "available"
    };
}

// ==========================================
// RENDER EXAMS
// ==========================================

function renderExams() {
    if (!examList) return;

    if (!assignedExams.length) {
        examList.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-journal-x"></i>
                <h6 class="mt-3">No Exams Assigned</h6>
                <p class="small mb-0">
                    Your trainer has not assigned any published exams yet.
                </p>
            </div>
        `;
        return;
    }

    examList.innerHTML = assignedExams.map(exam => {
        const status = getExamStatus(exam);

        return `
            <div class="exam-card">
                <div class="d-flex flex-wrap justify-content-between gap-3">

                    <div class="flex-grow-1">

                        <div class="d-flex align-items-center flex-wrap gap-2 mb-2">
                            <h5 class="mb-0">
                                ${escapeHTML(exam.title || "Untitled Exam")}
                            </h5>

                            <span class="exam-status ${status.className}">
                                ${status.label}
                            </span>
                        </div>

                        <p class="text-muted mb-3">
                            ${escapeHTML(
                                exam.description || "No exam description provided."
                            )}
                        </p>

                        <div class="exam-meta">

                            <span>
                                <i class="bi bi-clock"></i>
                                ${Number(exam.duration_minutes || 0)} Minutes
                            </span>

                            <span>
                                <i class="bi bi-award"></i>
                                ${Number(exam.total_marks || 0)} Marks
                            </span>

                            <span>
                                <i class="bi bi-file-text"></i>
                                ${escapeHTML(exam.exam_type || "Exam")}
                            </span>

                        </div>

                        <div class="exam-meta mt-2">

                            <span>
                                <i class="bi bi-calendar-event"></i>
                                Starts: ${formatDate(exam.start_time)}
                            </span>

                            <span>
                                <i class="bi bi-calendar-x"></i>
                                Ends: ${formatDate(exam.end_time)}
                            </span>

                        </div>

                    </div>

                    <div class="d-flex align-items-center">

                        <button
                            class="btn btn-outline-primary btn-sm"
                            data-exam-id="${escapeHTML(exam.id)}"
                            onclick="viewExamInstructions(this.dataset.examId)">

                            <i class="bi bi-info-circle me-1"></i>
                            View Instructions

                        </button>

                    </div>

                </div>
            </div>
        `;
    }).join("");
}

// ==========================================
// EXAM INSTRUCTIONS MODAL
// ==========================================

window.viewExamInstructions = function (examId) {
    const exam = assignedExams.find(item => item.id === examId);

    if (!exam) return;

    const title = document.getElementById("instructionExamTitle");
    const description = document.getElementById("instructionExamDescription");
    const duration = document.getElementById("instructionDuration");
    const marks = document.getElementById("instructionMarks");

    if (title) title.textContent = exam.title || "Exam";

    if (description) {
        description.textContent = exam.description || "No instructions provided.";
    }

    if (duration) {
        duration.textContent = `${Number(exam.duration_minutes || 0)} Minutes`;
    }

    if (marks) {
        marks.textContent = `${Number(exam.total_marks || 0)} Marks`;
    }

    instructionsModal?.show();
};

// ==========================================
// RENDER EXAM RESULTS
// ==========================================

function renderResults() {
    if (!resultsBody) return;

    if (!myAttempts.length) {
        resultsBody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center text-muted py-4">
                    <i class="bi bi-clipboard2-x fs-4 d-block mb-2"></i>
                    No exam results available yet.
                </td>
            </tr>
        `;
        return;
    }

    resultsBody.innerHTML = myAttempts.map(attempt => {
        const exam = assignedExams.find(
            item => item.id === attempt.exam_id
        );

        const submitted = Boolean(attempt.submitted_at);

        const marks = attempt.obtained_marks ?? "-";

        const totalMarks =
            attempt.total_marks ??
            exam?.total_marks ??
            "-";

        const percentage =
            attempt.percentage !== null &&
            attempt.percentage !== undefined
                ? `${Number(attempt.percentage).toFixed(2)}%`
                : "-";

        return `
            <tr>
                <td>
                    <strong>
                        ${escapeHTML(exam?.title || "Exam")}
                    </strong>
                </td>

                <td>
                    ${formatDate(attempt.submitted_at)}
                </td>

                <td>
                    ${escapeHTML(marks)} / ${escapeHTML(totalMarks)}
                </td>

                <td>
                    ${percentage}
                </td>

                <td>
                    <span class="exam-status ${
                        submitted
                            ? "status-completed"
                            : "status-upcoming"
                    }">
                        ${submitted ? "Submitted" : "In Progress"}
                    </span>
                </td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// LOADING STATE
// ==========================================

function setLoading() {
    if (examList) {
        examList.innerHTML = `
            <div class="empty-state">
                <div class="spinner-border text-primary mb-3"></div>
                <p class="mb-0">Loading exams...</p>
            </div>
        `;
    }

    if (resultsBody) {
        resultsBody.innerHTML = `
            <tr>
                <td colspan="5" class="text-center text-muted py-4">
                    Loading results...
                </td>
            </tr>
        `;
    }
}

// ==========================================
// MESSAGE
// ==========================================

function showMessage(message, type = "info") {
    if (!examMessage) return;

    examMessage.className = `alert alert-${type}`;
    examMessage.textContent = message;
    examMessage.classList.remove("d-none");
}

function hideMessage() {
    if (!examMessage) return;

    examMessage.classList.add("d-none");
}

// ==========================================
// DATE FORMAT
// ==========================================

function formatDate(value) {
    if (!value) return "Not scheduled";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "Not scheduled";
    }

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// ==========================================
// HTML SECURITY
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}
