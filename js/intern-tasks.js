
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// =====================================
// CODEVENTURE - INTERN TASK MANAGEMENT
// =====================================

const $ = (id) => document.getElementById(id);

let currentProfile = null;
let assignments = [];
let submissions = [];

const BUCKET_NAME = "task-submissions";

// =====================================
// HELPERS
// =====================================

function safeText(value) {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML;
}

function formatDate(date) {
    if (!date) return "Not specified";

    // Avoid timezone shifting for YYYY-MM-DD values.
    const value = String(date).split("T")[0];
    const parts = value.split("-");

    if (parts.length !== 3) return "Not specified";

    const parsed = new Date(
        Number(parts[0]),
        Number(parts[1]) - 1,
        Number(parts[2])
    );

    if (Number.isNaN(parsed.getTime())) return "Not specified";

    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function getTask(assignment) {
    return Array.isArray(assignment.tasks)
        ? assignment.tasks[0]
        : assignment.tasks;
}

function showMessage(message, type = "info") {
    $("taskMessage").className = `small mt-3 text-${type}`;
    $("taskMessage").textContent = message;
}

function showSubmissionMessage(message, type = "info") {
    $("submissionMessage").className = `small text-${type}`;
    $("submissionMessage").textContent = message;
}

function getSubmission(assignmentId) {
    return submissions.find(
        item => item.assignment_id === assignmentId
    );
}

// Submission status takes priority over assignment status.
function getEffectiveStatus(assignment) {
    const submission = getSubmission(assignment.id);

    if (submission?.status) {
        return submission.status;
    }

    return assignment.status || "assigned";
}

function statusBadge(status) {
    const styles = {
        assigned: ["warning", "Pending"],
        submitted: ["primary", "Submitted"],
        approved: ["success", "Approved"],
        rejected: ["danger", "Rejected"]
    };

    const [color, label] =
        styles[status] || ["secondary", status || "Unknown"];

    return `
        <span class="badge bg-${color}-subtle text-${color} px-3 py-2">
            ${safeText(label)}
        </span>
    `;
}

// =====================================
// INITIALIZATION
// =====================================

async function initializeTasks() {
    try {
        currentProfile = await getCurrentProfile();

        if (!currentProfile || !currentProfile.is_active) {
            window.location.href = "../login.html";
            return;
        }

        if (currentProfile.role !== "intern") {
            window.location.href = "../admin-dashboard.html";
            return;
        }

        const name = currentProfile.full_name || "Intern";
        const initial = name.charAt(0).toUpperCase();

        $("internName").textContent = name;
        $("internAvatar").textContent = initial;
        $("topbarAvatar").textContent = initial;

        await loadTasks();

    } catch (error) {
        console.error("Intern Tasks Initialization Error:", error);
        showMessage(error.message || "Unable to initialize tasks.", "danger");
    }
}

// =====================================
// LOAD TASKS
// =====================================

async function loadTasks() {
    $("tasksLoading").classList.remove("d-none");
    $("tasksContainer").innerHTML = "";
    $("emptyTasks").classList.add("d-none");

    try {
        const { data, error } = await supabase
            .from("task_assignments")
            .select(`
                id,
                task_id,
                intern_id,
                status,
                updated_at,
                tasks:task_id (
                    title,
                    description,
                    category,
                    difficulty,
                    deadline,
                    total_marks
                )
            `)
            .eq("intern_id", currentProfile.id)
            .order("updated_at", { ascending: false });

        if (error) throw error;

        assignments = data || [];

        await loadSubmissions();

        updateStatistics();
        await renderTasks();

        showMessage(
            `${assignments.length} assigned tasks loaded.`,
            "success"
        );

    } catch (error) {
        console.error("Load Tasks Error:", error);
        showMessage(error.message || "Unable to load tasks.", "danger");
    } finally {
        $("tasksLoading").classList.add("d-none");
    }
}

// =====================================
// LOAD SUBMISSIONS
// =====================================

async function loadSubmissions() {
    submissions = [];

    const assignmentIds = assignments.map(item => item.id);

    if (!assignmentIds.length) return;

    const { data, error } = await supabase
        .from("task_submissions")
        .select(`
            id,
            assignment_id,
            intern_id,
            github_url,
            submission_text,
            file_path,
            status,
            marks,
            feedback
        `)
        .eq("intern_id", currentProfile.id)
        .in("assignment_id", assignmentIds);

    if (error) throw error;

    submissions = data || [];
}

// =====================================
// STATISTICS
// =====================================

function updateStatistics() {
    $("totalTasks").textContent = assignments.length;

    $("pendingTasks").textContent =
        assignments.filter(item =>
            getEffectiveStatus(item) === "assigned"
        ).length;

    $("submittedTasks").textContent =
        assignments.filter(item =>
            getEffectiveStatus(item) === "submitted"
        ).length;

    $("approvedTasks").textContent =
        assignments.filter(item =>
            getEffectiveStatus(item) === "approved"
        ).length;
}

// =====================================
// FILE URL
// =====================================

async function getSubmissionFileUrl(path, download = false) {
    const options = download
        ? { download: true }
        : { download: false };

    const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrl(path, 600, options);

    if (error) throw error;

    return data.signedUrl;
}

// =====================================
// RENDER TASKS
// =====================================

async function renderTasks() {
    const search = $("taskSearch").value.trim().toLowerCase();
    const status = $("taskStatusFilter").value;

    const filtered = assignments.filter(assignment => {
        const task = getTask(assignment);
        const title = task?.title?.toLowerCase() || "";

        const matchesSearch = !search || title.includes(search);

        const matchesStatus =
            !status || getEffectiveStatus(assignment) === status;

        return matchesSearch && matchesStatus;
    });

    if (!filtered.length) {
        $("tasksContainer").innerHTML = "";
        $("emptyTasks").classList.remove("d-none");
        return;
    }

    $("emptyTasks").classList.add("d-none");

    const cards = await Promise.all(filtered.map(async assignment => {
        const task = getTask(assignment);
        const submission = getSubmission(assignment.id);

        if (!task) return "";

        const effectiveStatus = getEffectiveStatus(assignment);
        const canSubmit =
            !submission && effectiveStatus === "assigned";

        const category = task.category || "General";
        const difficulty = task.difficulty || "Not specified";

        let fileActions = "";

        if (submission?.file_path) {
            try {
                const viewUrl = await getSubmissionFileUrl(
                    submission.file_path,
                    false
                );

                const downloadUrl = await getSubmissionFileUrl(
                    submission.file_path,
                    true
                );

                fileActions = `
                    <div class="d-flex gap-2 flex-wrap mt-2">
                        <a href="${safeText(viewUrl)}"
                           target="_blank"
                           rel="noopener noreferrer"
                           class="btn btn-sm btn-outline-primary">
                            <i class="bi bi-eye me-1"></i>View File
                        </a>

                        <a href="${safeText(downloadUrl)}"
                           target="_blank"
                           rel="noopener noreferrer"
                           class="btn btn-sm btn-primary">
                            <i class="bi bi-download me-1"></i>Download
                        </a>
                    </div>
                `;
            } catch (error) {
                console.error("Intern file URL error:", error);

                fileActions = `
                    <p class="small text-danger mt-2 mb-0">
                        Unable to open uploaded file. Please contact Admin.
                    </p>
                `;
            }
        }

        return `
            <div class="col-xl-6 col-lg-12">
                <div class="card task-card h-100">
                    <div class="card-body p-4">

                        <div class="d-flex justify-content-between align-items-start gap-2 mb-3">
                            <div>
                                <span class="badge bg-light text-primary mb-2">
                                    ${safeText(category)}
                                </span>

                                <h5 class="fw-bold mb-1">
                                    ${safeText(task.title)}
                                </h5>
                            </div>

                            ${statusBadge(effectiveStatus)}
                        </div>

                        <p class="task-description">
                            ${safeText(task.description || "No description provided.")}
                        </p>

                        <div class="row g-3 task-meta mb-3">
                            <div class="col-6">
                                <i class="bi bi-calendar-event me-1"></i>
                                Deadline:
                                <strong>${formatDate(task.deadline)}</strong>
                            </div>

                            <div class="col-6">
                                <i class="bi bi-bar-chart me-1"></i>
                                Difficulty:
                                <strong>${safeText(difficulty)}</strong>
                            </div>

                            <div class="col-6">
                                <i class="bi bi-award me-1"></i>
                                Total Marks:
                                <strong>${safeText(task.total_marks ?? "-")}</strong>
                            </div>
                        </div>

                        ${submission ? `
                            <div class="submission-box mb-3">
                                <h6 class="fw-bold">
                                    <i class="bi bi-send-check text-primary me-1"></i>
                                    Submission Details
                                </h6>

                                <p class="small mb-2">
                                    Status: ${statusBadge(submission.status)}
                                </p>

                                ${submission.github_url ? `
                                    <a href="${safeText(submission.github_url)}"
                                       target="_blank"
                                       rel="noopener noreferrer"
                                       class="small">
                                        <i class="bi bi-github me-1"></i>
                                        View GitHub Repository
                                    </a>
                                ` : ""}

                                ${submission.submission_text ? `
                                    <p class="small mt-2 mb-0">
                                        ${safeText(submission.submission_text)}
                                    </p>
                                ` : ""}

                                ${submission.file_path ? `
                                    <p class="small mt-2 mb-0">
                                        <i class="bi bi-file-earmark-check me-1"></i>
                                        Uploaded file
                                    </p>
                                    ${fileActions}
                                ` : ""}

                                ${submission.marks !== null && submission.marks !== undefined ? `
                                    <p class="small mt-2 mb-0">
                                        Marks: <strong>${safeText(submission.marks)}</strong>
                                    </p>
                                ` : ""}

                                ${submission.feedback ? `
                                    <p class="small mt-2 mb-0">
                                        Feedback: ${safeText(submission.feedback)}
                                    </p>
                                ` : ""}
                            </div>
                        ` : ""}

                        ${canSubmit ? `
                            <button
                                class="btn btn-primary w-100"
                                data-action="submit"
                                data-id="${safeText(assignment.id)}">
                                <i class="bi bi-upload me-1"></i>
                                Submit Task
                            </button>
                        ` : ""}

                        ${effectiveStatus === "rejected" && submission ? `
                            <div class="alert alert-danger small mb-0">
                                Your submission was rejected.
                                Please contact Admin for resubmission.
                            </div>
                        ` : ""}

                    </div>
                </div>
            </div>
        `;
    }));

    $("tasksContainer").innerHTML = cards.join("");
}

// =====================================
// OPEN SUBMISSION MODAL
// =====================================

$("tasksContainer").addEventListener("click", event => {
    const button = event.target.closest('[data-action="submit"]');

    if (!button) return;

    const assignmentId = button.dataset.id;

    const assignment = assignments.find(
        item => item.id === assignmentId
    );

    if (!assignment) return;

    const task = getTask(assignment);

    $("taskSubmissionForm").reset();
    $("submissionAssignmentId").value = assignmentId;
    $("submissionTaskTitle").textContent =
        task?.title || "Task Submission";

    showSubmissionMessage("");

    bootstrap.Modal
        .getOrCreateInstance($("submissionModal"))
        .show();
});

// =====================================
// SUBMIT TASK
// =====================================

$("taskSubmissionForm").addEventListener("submit", async event => {
    event.preventDefault();

    const button = $("submitTaskButton");

    const assignmentId = $("submissionAssignmentId").value;
    const githubUrl = $("githubUrl").value.trim();
    const submissionText = $("submissionText").value.trim();
    const file = $("submissionFile").files[0];

    const assignment = assignments.find(
        item => item.id === assignmentId
    );

    if (!assignment || assignment.intern_id !== currentProfile.id) {
        showSubmissionMessage("Invalid task assignment.", "danger");
        return;
    }

    if (getSubmission(assignmentId)) {
        showSubmissionMessage(
            "A submission already exists for this task. Contact Admin if you need to resubmit.",
            "warning"
        );
        return;
    }

    if (!githubUrl && !submissionText && !file) {
        showSubmissionMessage(
            "Please provide a GitHub URL, description or file.",
            "danger"
        );
        return;
    }

    if (githubUrl) {
        try {
            const url = new URL(githubUrl);

            if (
                url.hostname !== "github.com" &&
                url.hostname !== "www.github.com"
            ) {
                showSubmissionMessage(
                    "Please enter a valid GitHub repository URL.",
                    "danger"
                );
                return;
            }
        } catch {
            showSubmissionMessage("Please enter a valid GitHub URL.", "danger");
            return;
        }
    }

    if (file) {
        const extension = file.name
            .substring(file.name.lastIndexOf("."))
            .toLowerCase();

        if (![".zip", ".pdf"].includes(extension)) {
            showSubmissionMessage(
                "Only ZIP and PDF files are allowed.",
                "danger"
            );
            return;
        }

        if (file.size > 10 * 1024 * 1024) {
            showSubmissionMessage(
                "File size must be 10 MB or less.",
                "danger"
            );
            return;
        }
    }

    button.disabled = true;
    button.innerHTML = `
        <span class="spinner-border spinner-border-sm me-1"></span>
        Submitting...
    `;

    let uploadedPath = null;
    let submissionInserted = false;

    try {
        if (file) {
            const cleanName = file.name.replace(
                /[^a-zA-Z0-9._-]/g,
                "_"
            );

            uploadedPath =
                `${currentProfile.id}/${assignmentId}/${Date.now()}_${cleanName}`;

            const { error: uploadError } = await supabase.storage
                .from(BUCKET_NAME)
                .upload(uploadedPath, file, {
                    upsert: false,
                    contentType: file.type || "application/octet-stream"
                });

            if (uploadError) throw uploadError;
        }

        const { error: insertError } = await supabase
            .from("task_submissions")
            .insert({
                assignment_id: assignmentId,
                intern_id: currentProfile.id,
                github_url: githubUrl || null,
                submission_text: submissionText || null,
                file_path: uploadedPath,
                status: "submitted"
            });

        if (insertError) throw insertError;

        submissionInserted = true;

        // Update assignment status.
        const { error: updateError } = await supabase
            .from("task_assignments")
            .update({ status: "submitted" })
            .eq("id", assignmentId)
            .eq("intern_id", currentProfile.id);

        if (updateError) {
            console.error("Assignment status update error:", updateError);

            showSubmissionMessage(
                "Submission saved, but assignment status could not be updated. Admin can still see your submission.",
                "warning"
            );
        }

        bootstrap.Modal
            .getOrCreateInstance($("submissionModal"))
            .hide();

        $("taskSubmissionForm").reset();

        await loadTasks();

        showMessage(
            "Task submitted successfully.",
            "success"
        );

    } catch (error) {
        console.error("Task Submission Error:", error);

        // Delete uploaded file only if submission insert failed.
        if (uploadedPath && !submissionInserted) {
            const { error: removeError } = await supabase.storage
                .from(BUCKET_NAME)
                .remove([uploadedPath]);

            if (removeError) {
                console.error("Uploaded file cleanup error:", removeError);
            }
        }

        showSubmissionMessage(
            error.message || "Task submission failed.",
            "danger"
        );

    } finally {
        button.disabled = false;
        button.innerHTML = `
            <i class="bi bi-send me-1"></i>
            Submit Task
        `;
    }
});

// =====================================
// FILTERS
// =====================================

$("taskSearch").addEventListener("input", renderTasks);

$("taskStatusFilter").addEventListener("change", renderTasks);

$("clearTaskFilters").addEventListener("click", async () => {
    $("taskSearch").value = "";
    $("taskStatusFilter").value = "";

    await renderTasks();
});

// =====================================
// REFRESH
// =====================================

$("refreshTasksButton").addEventListener("click", loadTasks);

// =====================================
// SIDEBAR
// =====================================

$("menuToggle")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("active");
});

// =====================================
// LOGOUT
// =====================================

$("logoutButton")?.addEventListener("click", async () => {
    await logout();
});

// =====================================
// START
// =====================================

initializeTasks();
