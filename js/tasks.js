import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM - ADMIN TASK MANAGEMENT
// ==========================================

const $ = (id) => document.getElementById(id);

let currentAdmin = null;
let allTasks = [];
let allInterns = [];
let allSubmissions = [];

let taskModal = null;
let reviewModal = null;

const BUCKET_NAME = "task-submissions";
const today = new Date().toISOString().split("T")[0];

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", async () => {
    taskModal = new bootstrap.Modal($("taskModal"));
    reviewModal = new bootstrap.Modal($("taskReviewModal"));

    $("taskDeadline").min = today;

    $("taskForm").addEventListener("submit", createTask);
    $("taskInterns").addEventListener("change", handleInternSelection);
    $("taskReviewForm").addEventListener("submit", reviewSubmission);

    $("refreshTasksButton").addEventListener("click", loadTasks);
    $("taskSearch").addEventListener("input", renderTasks);
    $("taskStatusFilter").addEventListener("change", renderTasks);

    $("logoutButton").addEventListener("click", logout);

    $("menuToggle").addEventListener("click", () => {
        $("sidebar").classList.toggle("open");
    });

    await initializePage();
});

// ==========================================
// ADMIN AUTHENTICATION
// ==========================================

async function initializePage() {
    try {
        currentAdmin = await getCurrentProfile();

        if (!currentAdmin) {
            window.location.replace("../login.html");
            return;
        }

        if (
            currentAdmin.role !== "admin" ||
            !currentAdmin.is_active
        ) {
            window.location.replace("../intern-dashboard.html");
            return;
        }

        await loadInterns();
        await loadTasks();

    } catch (error) {
        console.error("ADMIN VERIFICATION ERROR:", error);
        showMessage(
            "Unable to verify administrator: " + error.message,
            "danger"
        );
    }
}

// ==========================================
// MESSAGE
// ==========================================

function showMessage(message, type = "info") {
    $("taskMessage").innerHTML = `
        <span class="text-${type}">
            ${escapeHTML(message)}
        </span>
    `;
}

function escapeHTML(value) {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML;
}

// ==========================================
// LOAD INTERNS
// ==========================================

async function loadInterns() {
    const select = $("taskInterns");

    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id")
        .eq("role", "intern")
        .eq("is_active", true)
        .order("full_name");

    if (error) throw error;

    allInterns = data || [];
    select.innerHTML = "";

    const allOption = document.createElement("option");
    allOption.value = "__ALL__";
    allOption.textContent = "All Interns — Select all active interns";

    select.appendChild(allOption);

    if (!allInterns.length) {
        allOption.disabled = true;
        select.appendChild(new Option("No active interns found", ""));
        return;
    }

    allInterns.forEach(intern => {
        const option = document.createElement("option");

        option.value = intern.id;
        option.textContent =
            `${intern.full_name} (${intern.login_id})`;

        select.appendChild(option);
    });
}

// ==========================================
// SELECT ALL ACTIVE INTERNS
// ==========================================

function handleInternSelection() {
    const select = $("taskInterns");

    const allOption = Array.from(select.options)
        .find(option => option.value === "__ALL__");

    if (!allOption || !allOption.selected) return;

    Array.from(select.options).forEach(option => {
        if (
            option.value &&
            option.value !== "__ALL__" &&
            !option.disabled
        ) {
            option.selected = true;
        }
    });

    allOption.selected = false;
}

// ==========================================
// CREATE TASK AND ASSIGN
// ==========================================

async function createTask(event) {
    event.preventDefault();

    const button = $("saveTaskButton");

    button.disabled = true;
    button.textContent = "Saving...";

    let createdTaskId = null;

    try {
        const title = $("taskTitle").value.trim();
        const description = $("taskDescription").value.trim();
        const category = $("taskCategory").value;
        const difficulty = $("taskDifficulty").value;
        const deadline = $("taskDeadline").value;
        const totalMarks = Number($("taskMarks").value);

        const internIds = Array.from(
            $("taskInterns").selectedOptions
        )
            .map(option => option.value)
            .filter(value => value && value !== "__ALL__");

        if (!title || !description || !deadline) {
            throw new Error("Please fill all required fields.");
        }

        if (!internIds.length) {
            throw new Error("Please select at least one intern.");
        }

        if (deadline < today) {
            throw new Error("Deadline cannot be in the past.");
        }

        if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
            throw new Error("Enter valid total marks.");
        }

        const { data: task, error: taskError } = await supabase
            .from("tasks")
            .insert({
                title,
                description,
                category,
                difficulty,
                deadline,
                total_marks: totalMarks,
                created_by: currentAdmin.id
            })
            .select()
            .single();

        if (taskError) throw taskError;

        createdTaskId = task.id;

        const assignments = internIds.map(internId => ({
            task_id: task.id,
            intern_id: internId,
            status: "assigned"
        }));

        const { error: assignmentError } = await supabase
            .from("task_assignments")
            .insert(assignments);

        if (assignmentError) throw assignmentError;

        showMessage(
            "Task created and assigned successfully!",
            "success"
        );

        $("taskForm").reset();
        $("taskDeadline").min = today;
        $("taskMarks").value = 10;

        taskModal.hide();

        await loadTasks();

    } catch (error) {
        console.error("CREATE TASK ERROR:", error);

        if (createdTaskId) {
            const { error: cleanupError } = await supabase
                .from("tasks")
                .delete()
                .eq("id", createdTaskId);

            if (cleanupError) {
                console.error("TASK CLEANUP ERROR:", cleanupError);
            }
        }

        showMessage(
            error.message || "Unable to create task.",
            "danger"
        );

    } finally {
        button.disabled = false;
        button.textContent = "Save Task";
    }
}

// ==========================================
// GET EFFECTIVE STATUS
// ==========================================

function getSubmission(assignmentId) {
    return allSubmissions.find(
        submission => submission.assignment_id === assignmentId
    );
}

function getEffectiveStatus(assignment) {
    const submission = getSubmission(assignment.id);

    if (submission?.status) {
        return submission.status;
    }

    return assignment.status || "assigned";
}

// ==========================================
// LOAD TASKS AND SUBMISSIONS
// ==========================================

async function loadTasks() {
    const tbody = $("taskTableBody");

    tbody.innerHTML = `
        <tr>
            <td colspan="6" class="text-center py-4">
                Loading tasks...
            </td>
        </tr>
    `;

    try {
        const { data, error } = await supabase
            .from("task_assignments")
            .select(`
                id,
                status,
                intern_id,
                task_id,
                updated_at,
                tasks:task_id (
                    id,
                    title,
                    category,
                    deadline,
                    total_marks
                ),
                profiles:intern_id (
                    full_name,
                    login_id
                )
            `)
            .order("updated_at", { ascending: false });

        if (error) throw error;

        allTasks = data || [];
        allSubmissions = [];

        const assignmentIds = allTasks.map(item => item.id);

        if (assignmentIds.length) {
            const { data: submissionData, error: submissionError } =
                await supabase
                    .from("task_submissions")
                    .select(`
                        id,
                        assignment_id,
                        intern_id,
                        file_path,
                        github_url,
                        submission_text,
                        status,
                        marks,
                        feedback
                    `)
                    .in("assignment_id", assignmentIds);

            if (submissionError) throw submissionError;

            allSubmissions = submissionData || [];
        }

        await loadStatistics();
        renderTasks();

    } catch (error) {
        console.error("LOAD TASKS ERROR:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-danger py-4">
                    ${escapeHTML(error.message)}
                </td>
            </tr>
        `;

        showMessage(error.message, "danger");
    }
}

// ==========================================
// STATISTICS
// ==========================================

async function loadStatistics() {
    const { count, error } = await supabase
        .from("tasks")
        .select("*", {
            count: "exact",
            head: true
        });

    if (error) throw error;

    $("totalTasks").textContent = count ?? 0;

    $("assignedTasks").textContent =
        allTasks.filter(item =>
            getEffectiveStatus(item) === "assigned"
        ).length;

    $("submittedTasks").textContent =
        allTasks.filter(item =>
            getEffectiveStatus(item) === "submitted"
        ).length;

    $("reviewedTasks").textContent =
        allTasks.filter(item =>
            ["approved", "rejected"].includes(
                getEffectiveStatus(item)
            )
        ).length;
}

// ==========================================
// RENDER TASK TABLE
// ==========================================

function renderTasks() {
    const tbody = $("taskTableBody");

    const search = $("taskSearch").value.toLowerCase().trim();
    const status = $("taskStatusFilter").value;

    const filtered = allTasks.filter(item => {
        const title = item.tasks?.title || "";
        const intern = item.profiles?.full_name || "";
        const loginId = item.profiles?.login_id || "";

        const matchesSearch =
            title.toLowerCase().includes(search) ||
            intern.toLowerCase().includes(search) ||
            loginId.toLowerCase().includes(search);

        const matchesStatus =
            !status || getEffectiveStatus(item) === status;

        return matchesSearch && matchesStatus;
    });

    if (!filtered.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-muted py-4">
                    No tasks found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(item => {
        const task = item.tasks || {};
        const intern = item.profiles || {};
        const effectiveStatus = getEffectiveStatus(item);

        const badgeClass = {
            assigned: "warning",
            submitted: "info",
            approved: "success",
            rejected: "danger"
        }[effectiveStatus] || "secondary";

        const submission = getSubmission(item.id);

        return `
            <tr>
                <td>
                    <strong>${escapeHTML(task.title || "Untitled")}</strong>
                </td>

                <td>${escapeHTML(task.category || "-")}</td>

                <td>${formatDate(task.deadline)}</td>

                <td>
                    ${escapeHTML(intern.full_name || "Intern")}
                    <br>
                    <small class="text-muted">
                        ${escapeHTML(intern.login_id || "")}
                    </small>
                </td>

                <td>
                    <span class="badge bg-${badgeClass}">
                        ${escapeHTML(effectiveStatus)}
                    </span>
                </td>

                <td>
                    <div class="d-flex gap-2 flex-wrap">
                        ${
                            submission
                                ? `
                                    <button
                                        class="btn btn-sm btn-primary"
                                        onclick="window.openTaskReview('${item.id}')">
                                        ${effectiveStatus === "submitted" ? "Review" : "View"}
                                    </button>
                                `
                                : ""
                        }

                        <button
                            class="btn btn-sm btn-danger"
                            onclick="window.deleteTask('${item.id}')">
                            <i class="bi bi-trash"></i>
                            Delete
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// DATE FORMAT
// ==========================================

function formatDate(date) {
    if (!date) return "-";

    const value = String(date).split("T")[0];
    const parts = value.split("-");

    if (parts.length !== 3) return "-";

    const parsed = new Date(
        Number(parts[0]),
        Number(parts[1]) - 1,
        Number(parts[2])
    );

    if (Number.isNaN(parsed.getTime())) return "-";

    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

// ==========================================
// OPEN SUBMISSION REVIEW
// ==========================================

async function openTaskReview(assignmentId) {
    try {
        const submission = getSubmission(assignmentId);

        if (!submission) {
            throw new Error("Submission not found for this task.");
        }

        $("reviewSubmissionId").value = submission.id;

        let fileHTML = "";

        if (submission.file_path) {
            fileHTML = `
                <div class="d-flex gap-2 flex-wrap mt-3">
                    <button type="button"
                        class="btn btn-outline-primary btn-sm"
                        id="viewSubmissionFile">
                        <i class="bi bi-eye me-1"></i>
                        View File
                    </button>

                    <button type="button"
                        class="btn btn-primary btn-sm"
                        id="downloadSubmission">
                        <i class="bi bi-download me-1"></i>
                        Download File
                    </button>
                </div>
            `;
        }

        $("submissionDetails").innerHTML = `
            <p><strong>Submission:</strong></p>

            <p>${escapeHTML(
                submission.submission_text || "No description"
            )}</p>

            ${
                submission.github_url
                    ? `
                        <p>
                            <a href="${escapeHTML(submission.github_url)}"
                               target="_blank"
                               rel="noopener noreferrer">
                                <i class="bi bi-github me-1"></i>
                                Open GitHub Repository
                            </a>
                        </p>
                    `
                    : ""
            }

            ${fileHTML}
        `;

        $("reviewMarks").value = submission.marks ?? "";
        $("reviewFeedback").value = submission.feedback ?? "";

        $("reviewDecision").value =
            submission.status === "rejected"
                ? "rejected"
                : "approved";

        if (submission.file_path) {
            $("viewSubmissionFile").addEventListener(
                "click",
                () => openSubmissionFile(submission.file_path)
            );

            $("downloadSubmission").addEventListener(
                "click",
                () => downloadSubmission(submission.file_path)
            );
        }

        // Only allow review action for a submitted record.
        const submitButton = $("taskReviewForm").querySelector(
            'button[type="submit"]'
        );

        if (submitButton) {
            submitButton.disabled = submission.status !== "submitted";
        }

        reviewModal.show();

    } catch (error) {
        console.error("OPEN REVIEW ERROR:", error);

        showMessage(
            "Unable to open submission: " + error.message,
            "danger"
        );
    }
}

window.openTaskReview = openTaskReview;

// ==========================================
// VIEW SUBMISSION FILE
// ==========================================

async function openSubmissionFile(path) {
    try {
        const { data, error } = await supabase.storage
            .from(BUCKET_NAME)
            .createSignedUrl(path, 600);

        if (error) throw error;

        window.open(data.signedUrl, "_blank", "noopener");

    } catch (error) {
        console.error("VIEW FILE ERROR:", error);
        alert("Unable to view submission file: " + error.message);
    }
}

// ==========================================
// DOWNLOAD SUBMISSION FILE
// ==========================================

async function downloadSubmission(path) {
    try {
        const { data, error } = await supabase.storage
            .from(BUCKET_NAME)
            .createSignedUrl(path, 600, {
                download: true
            });

        if (error) throw error;

        window.open(data.signedUrl, "_blank", "noopener");

    } catch (error) {
        console.error("DOWNLOAD ERROR:", error);
        alert("Unable to download submission: " + error.message);
    }
}

// ==========================================
// REVIEW SUBMISSION
// ==========================================

async function reviewSubmission(event) {
    event.preventDefault();

    const button = $("taskReviewForm").querySelector(
        'button[type="submit"]'
    );

    button.disabled = true;
    button.textContent = "Submitting...";

    try {
        const submissionId = $("reviewSubmissionId").value;
        const marks = Number($("reviewMarks").value);
        const feedback = $("reviewFeedback").value.trim();
        const decision = $("reviewDecision").value;

        if (!submissionId) {
            throw new Error("Submission not found.");
        }

        if (!Number.isFinite(marks) || marks < 0) {
            throw new Error("Enter valid marks.");
        }

        if (!["approved", "rejected"].includes(decision)) {
            throw new Error("Invalid review decision.");
        }

        const selectedSubmission = allSubmissions.find(
            item => item.id === submissionId
        );

        if (!selectedSubmission) {
            throw new Error("Submission record not found.");
        }

        const assignment = allTasks.find(
            item => item.id === selectedSubmission.assignment_id
        );

        const maximumMarks = Number(
            assignment?.tasks?.total_marks
        );

        if (
            Number.isFinite(maximumMarks) &&
            maximumMarks > 0 &&
            marks > maximumMarks
        ) {
            throw new Error(
                `Marks cannot exceed ${maximumMarks}.`
            );
        }

        const { data: updatedSubmission, error: submissionError } =
            await supabase
                .from("task_submissions")
                .update({
                    status: decision,
                    marks,
                    feedback,
                    reviewed_by: currentAdmin.id
                })
                .eq("id", submissionId)
                .select("assignment_id")
                .single();

        if (submissionError) throw submissionError;

        const { error: assignmentError } = await supabase
            .from("task_assignments")
            .update({
                status: decision
            })
            .eq("id", updatedSubmission.assignment_id);

        if (assignmentError) {
            throw new Error(
                "Submission reviewed, but assignment status update failed: " +
                assignmentError.message
            );
        }

        reviewModal.hide();

        showMessage(
            `Submission ${decision} successfully.`,
            "success"
        );

        await loadTasks();

    } catch (error) {
        console.error("REVIEW ERROR:", error);

        showMessage(
            error.message || "Unable to review submission.",
            "danger"
        );

    } finally {
        button.disabled = false;
        button.textContent = "Submit Review";
    }
}

// ==========================================
// DELETE SINGLE INTERN TASK ASSIGNMENT
// ==========================================

async function deleteTask(assignmentId) {
    const confirmed = confirm(
        "Are you sure you want to delete this task assignment for this intern? Other interns' assignments will remain unchanged."
    );

    if (!confirmed) return;

    try {
        // Delete only this intern's submission.
        const { error: submissionError } = await supabase
            .from("task_submissions")
            .delete()
            .eq("assignment_id", assignmentId);

        if (submissionError) throw submissionError;

        // Delete only this intern's assignment.
        const { error: assignmentError } = await supabase
            .from("task_assignments")
            .delete()
            .eq("id", assignmentId);

        if (assignmentError) throw assignmentError;

        showMessage(
            "Task assignment deleted successfully.",
            "success"
        );

        await loadTasks();

    } catch (error) {
        console.error("DELETE ASSIGNMENT ERROR:", error);

        showMessage(
            error.message || "Unable to delete task assignment.",
            "danger"
        );
    }
}

window.deleteTask = deleteTask;