
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

let currentIntern = null;
let assignedExams = [];
let myAttempts = [];

const $ = id => document.getElementById(id);

const examList = $("examList");
const resultsBody = $("myExamResults");
const examMessage = $("examMessage");
const refreshButton = $("refreshExamsButton");

let instructionsModal = null;

document.addEventListener("DOMContentLoaded", initializePage);

async function initializePage() {
    try {
        currentIntern = await getCurrentProfile();

        if (!currentIntern || currentIntern.role !== "intern") {
            window.location.href = "../index.html";
            return;
        }

        updateInternProfile();
        initializeSidebar();

        const modalElement = $("examInstructionsModal");
        if (modalElement && window.bootstrap) {
            instructionsModal = new bootstrap.Modal(modalElement);
        }

        refreshButton?.addEventListener("click", loadExamData);

        examList?.addEventListener("click", handleExamAction);

        await loadExamData();

    } catch (error) {
        console.error("Exam initialization:", error);
        showMessage(error.message || "Unable to initialize exam page.", "danger");
    }
}

function updateInternProfile() {
    const name = currentIntern.full_name || currentIntern.login_id || "Intern";
    const initial = name.charAt(0).toUpperCase();

    if ($("internName")) $("internName").textContent = name;
    if ($("internAvatar")) $("internAvatar").textContent = initial;
    if ($("topbarAvatar")) $("topbarAvatar").textContent = initial;
}

function initializeSidebar() {
    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    $("logoutButton")?.addEventListener("click", async () => {
        await logout();
        window.location.href = "../index.html";
    });
}

async function loadExamData() {
    if (!currentIntern) return;

    setLoading();
    hideMessage();

    if (refreshButton) refreshButton.disabled = true;

    try {
        const { data: assignments, error: assignmentError } = await supabase
            .from("exam_assignments")
            .select("exam_id")
            .eq("intern_id", currentIntern.id);

        if (assignmentError) throw assignmentError;

        const examIds = [...new Set(
            (assignments || []).map(item => item.exam_id).filter(Boolean)
        )];

        if (!examIds.length) {
            assignedExams = [];
            myAttempts = [];
            updateStatistics();
            renderExams();
            renderResults();
            return;
        }

        const { data: exams, error: examError } = await supabase
            .from("exams")
            .select(`
                id,title,description,exam_type,duration_minutes,total_marks,
                negative_marks,start_time,end_time,status
            `)
            .in("id", examIds)
            .eq("status", "published");

        if (examError) throw examError;

        const { data: attempts, error: attemptError } = await supabase
            .from("exam_attempts")
            .select(`
                id,exam_id,intern_id,attempt_number,started_at,submitted_at,
                status,obtained_marks,total_marks,percentage,feedback
            `)
            .eq("intern_id", currentIntern.id)
            .order("started_at", { ascending: false });

        if (attemptError) throw attemptError;

        assignedExams = exams || [];
        myAttempts = attempts || [];

        updateStatistics();
        renderExams();
        renderResults();

    } catch (error) {
        console.error("Load exams:", error);
        showMessage(error.message || "Unable to load exams.", "danger");

        examList.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-exclamation-circle"></i>
                <h6 class="mt-2">Unable to load exams</h6>
                <p class="small mb-0">Please refresh the page.</p>
            </div>`;
    } finally {
        if (refreshButton) refreshButton.disabled = false;
    }
}

function getLatestAttempt(examId) {
    return myAttempts
        .filter(a => a.exam_id === examId)
        .sort((a, b) =>
            new Date(b.started_at || 0) - new Date(a.started_at || 0)
        )[0] || null;
}

function isSubmitted(attempt) {
    return Boolean(
        attempt?.submitted_at ||
        ["submitted", "completed", "evaluated"].includes(
            String(attempt?.status || "").toLowerCase()
        )
    );
}

function getExamStatus(exam) {
    const now = Date.now();
    const start = exam.start_time ? new Date(exam.start_time).getTime() : null;
    const end = exam.end_time ? new Date(exam.end_time).getTime() : null;
    const attempt = getLatestAttempt(exam.id);

    if (isSubmitted(attempt)) {
        return { label: "Completed", className: "status-completed", type: "completed" };
    }

    if (attempt && !isSubmitted(attempt)) {
        return { label: "In Progress", className: "status-available", type: "in_progress" };
    }

    if (start && now < start) {
        return { label: "Upcoming", className: "status-upcoming", type: "upcoming" };
    }

    if (end && now > end) {
        return { label: "Closed", className: "status-closed", type: "closed" };
    }

    return { label: "Available", className: "status-available", type: "available" };
}

function updateStatistics() {
    const now = Date.now();

    const completedIds = new Set(
        myAttempts.filter(isSubmitted).map(a => a.exam_id)
    );

    const upcoming = assignedExams.filter(exam => {
        const start = exam.start_time ? new Date(exam.start_time).getTime() : null;
        return start && start > now && !completedIds.has(exam.id);
    });

    if ($("assignedExamCount")) $("assignedExamCount").textContent = assignedExams.length;
    if ($("upcomingExamCount")) $("upcomingExamCount").textContent = upcoming.length;
    if ($("completedExamCount")) $("completedExamCount").textContent = completedIds.size;
}

function renderExams() {
    if (!examList) return;

    if (!assignedExams.length) {
        examList.innerHTML = `
            <div class="empty-state">
                <i class="bi bi-journal-x"></i>
                <h6 class="mt-3">No Exams Assigned</h6>
                <p class="small mb-0">Your trainer has not assigned any published exams yet.</p>
            </div>`;
        return;
    }

    examList.innerHTML = assignedExams.map(exam => {
        const status = getExamStatus(exam);
        const attempt = getLatestAttempt(exam.id);

        let actionButton = "";

        if (status.type === "available" || status.type === "in_progress") {
            actionButton = `
                <button class="btn btn-primary btn-sm"
                    data-action="start"
                    data-exam-id="${escapeHTML(exam.id)}">
                    <i class="bi bi-play-circle me-1"></i>
                    ${status.type === "in_progress" ? "Continue Exam" : "Start Exam"}
                </button>`;
        } else if (status.type === "upcoming") {
            actionButton = `<button class="btn btn-secondary btn-sm" disabled>Not Started Yet</button>`;
        } else if (status.type === "closed") {
            actionButton = `<button class="btn btn-secondary btn-sm" disabled>Exam Closed</button>`;
        } else {
            actionButton = `<button class="btn btn-success btn-sm" disabled>
                <i class="bi bi-check-circle me-1"></i>Submitted
            </button>`;
        }

        return `
            <div class="exam-card">
                <div class="d-flex flex-wrap justify-content-between gap-3">
                    <div class="flex-grow-1">
                        <div class="d-flex align-items-center flex-wrap gap-2 mb-2">
                            <h5 class="mb-0">${escapeHTML(exam.title || "Untitled Exam")}</h5>
                            <span class="exam-status ${status.className}">${status.label}</span>
                        </div>

                        <p class="text-muted mb-3">
                            ${escapeHTML(exam.description || "No description provided.")}
                        </p>

                        <div class="exam-meta">
                            <span><i class="bi bi-clock"></i>${Number(exam.duration_minutes || 0)} Minutes</span>
                            <span><i class="bi bi-award"></i>${Number(exam.total_marks || 0)} Marks</span>
                            <span><i class="bi bi-file-text"></i>${escapeHTML(exam.exam_type || "Exam")}</span>
                        </div>

                        <div class="exam-meta mt-2">
                            <span><i class="bi bi-calendar-event"></i>Starts: ${formatDate(exam.start_time)}</span>
                            <span><i class="bi bi-calendar-x"></i>Ends: ${formatDate(exam.end_time)}</span>
                        </div>

                        ${attempt && !isSubmitted(attempt) ? `
                            <small class="text-primary d-block mt-2">
                                Your attempt is already in progress.
                            </small>` : ""}
                    </div>

                    <div class="d-flex flex-wrap align-items-center gap-2">
                        <button class="btn btn-outline-primary btn-sm"
                            data-action="instructions"
                            data-exam-id="${escapeHTML(exam.id)}">
                            <i class="bi bi-info-circle me-1"></i>Instructions
                        </button>
                        ${actionButton}
                    </div>
                </div>
            </div>`;
    }).join("");
}

async function handleExamAction(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const examId = button.dataset.examId;
    const action = button.dataset.action;
    const exam = assignedExams.find(item => item.id === examId);

    if (!exam) return;

    if (action === "instructions") {
        viewExamInstructions(exam);
        return;
    }

    if (action === "start") {
        await startOrContinueExam(exam, button);
    }
}

function viewExamInstructions(exam) {
    $("instructionExamTitle").textContent = exam.title || "Exam";
    $("instructionExamDescription").textContent =
        exam.description || "No instructions provided.";
    $("instructionDuration").textContent =
        `${Number(exam.duration_minutes || 0)} Minutes`;
    $("instructionMarks").textContent =
        `${Number(exam.total_marks || 0)} Marks`;

    instructionsModal?.show();
}

async function startOrContinueExam(exam, button) {
    const originalHTML = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner-border spinner-border-sm"></span> Please wait...`;

    try {
        const latest = getLatestAttempt(exam.id);

        if (latest && !isSubmitted(latest)) {
            const expiry = new Date(latest.started_at).getTime() +
                Number(exam.duration_minutes || 0) * 60000;

            if (Date.now() >= expiry) {
                await submitExpiredAttempt(latest);
                showMessage("Your previous attempt expired and was submitted.", "warning");
                await loadExamData();
                return;
            }

            window.location.href =
                `./take-exam.html?exam=${encodeURIComponent(exam.id)}&attempt=${encodeURIComponent(latest.id)}`;
            return;
        }

        const now = new Date();

        if (exam.start_time && now < new Date(exam.start_time)) {
            showMessage("This exam has not started yet.", "warning");
            return;
        }

        if (exam.end_time && now > new Date(exam.end_time)) {
            showMessage("This exam is closed.", "warning");
            await loadExamData();
            return;
        }

        const { count, error: countError } = await supabase
            .from("exam_attempts")
            .select("id", { count: "exact", head: true })
            .eq("exam_id", exam.id)
            .eq("intern_id", currentIntern.id);

        if (countError) throw countError;

        const { data: attempt, error } = await supabase
            .from("exam_attempts")
            .insert({
                exam_id: exam.id,
                intern_id: currentIntern.id,
                attempt_number: (count || 0) + 1,
                started_at: now.toISOString(),
                status: "in_progress",
                total_marks: Number(exam.total_marks || 0)
            })
            .select("id")
            .single();

        if (error) throw error;

        window.location.href =
            `./take-exam.html?exam=${encodeURIComponent(exam.id)}&attempt=${encodeURIComponent(attempt.id)}`;

    } catch (error) {
        console.error("Start exam:", error);
        showMessage(
            error.message || "Unable to start exam. Check your database permissions.",
            "danger"
        );
    } finally {
        button.disabled = false;
        button.innerHTML = originalHTML;
    }
}

async function submitExpiredAttempt(attempt) {
    const { error } = await supabase
        .from("exam_attempts")
        .update({
            submitted_at: new Date().toISOString(),
            status: "submitted"
        })
        .eq("id", attempt.id)
        .eq("intern_id", currentIntern.id);

    if (error) throw error;
}

function renderResults() {
    if (!resultsBody) return;

    const submittedAttempts = myAttempts.filter(isSubmitted);

    if (!submittedAttempts.length) {
        resultsBody.innerHTML = `
            <tr><td colspan="5" class="text-center text-muted py-4">
                <i class="bi bi-clipboard2-x fs-4 d-block mb-2"></i>
                No exam results available yet.
            </td></tr>`;
        return;
    }

    resultsBody.innerHTML = submittedAttempts.map(attempt => {
        const exam = assignedExams.find(item => item.id === attempt.exam_id);
        const marks = attempt.obtained_marks ?? "Pending";
        const total = attempt.total_marks ?? exam?.total_marks ?? "-";
        const percentage = attempt.percentage == null
            ? "Pending"
            : `${Number(attempt.percentage).toFixed(2)}%`;

        return `
            <tr>
                <td><strong>${escapeHTML(exam?.title || "Exam")}</strong></td>
                <td>${formatDate(attempt.submitted_at)}</td>
                <td>${escapeHTML(marks)} / ${escapeHTML(total)}</td>
                <td>${escapeHTML(percentage)}</td>
                <td><span class="exam-status status-completed">Submitted</span></td>
            </tr>`;
    }).join("");
}

function setLoading() {
    if (examList) {
        examList.innerHTML = `
            <div class="empty-state">
                <div class="spinner-border text-primary mb-3"></div>
                <p class="mb-0">Loading exams...</p>
            </div>`;
    }

    if (resultsBody) {
        resultsBody.innerHTML = `
            <tr><td colspan="5" class="text-center text-muted py-4">Loading results...</td></tr>`;
    }
}

function showMessage(message, type = "info") {
    if (!examMessage) return;
    examMessage.className = `alert alert-${type}`;
    examMessage.textContent = message;
    examMessage.classList.remove("d-none");
}

function hideMessage() {
    examMessage?.classList.add("d-none");
}

function formatDate(value) {
    if (!value) return "Not scheduled";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not scheduled";

    return date.toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    });
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;",
        '"': "&quot;", "'": "&#039;"
    })[char]);
}
