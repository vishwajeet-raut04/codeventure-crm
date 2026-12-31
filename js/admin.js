
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

const $ = (id) => document.getElementById(id);

let currentAdminProfile = null;
let meetLinkLoaded = false;

// =====================================
// GET CURRENT ADMIN PROFILE
// =====================================

async function getUserProfile() {
    const {
        data: { user },
        error: authError
    } = await supabase.auth.getUser();

    if (authError) throw authError;
    if (!user) return null;

    const { data: profile, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id, role, is_active")
        .eq("id", user.id)
        .maybeSingle();

    if (error) throw error;

    return profile;
}

// =====================================
// HELPER FUNCTIONS
// =====================================

function showMessage(message) {
    const element = $("dashboardMessage");
    if (element) element.textContent = message;
}

function formatDate(date) {
    return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(date);
}

function getTodayDate() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function safeText(value) {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML;
}

function setCount(id, value) {
    const element = $(id);
    if (element) element.textContent = value ?? 0;
}

function showTableMessage(id, message, colspan) {
    const tbody = $(id);
    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="${colspan}" class="text-center">
                ${safeText(message)}
            </td>
        </tr>
    `;
}

async function runDashboardQuery(name, callback) {
    try {
        await callback();
        console.log("SUCCESS:", name);
    } catch (error) {
        console.error(`FAILED: ${name}`, error);
    }
}

// =====================================
// DASHBOARD SECTION SWITCHING
// =====================================

function showDashboardSection() {
    $("dashboardSection").style.display = "block";
    $("joinUsSection").style.display = "none";

    $("topbarTitle").textContent = "Dashboard";
    $("topbarSubtitle").textContent = "Welcome to CodeVenture CRM";

    document.querySelectorAll(".sidebar-nav .nav-item").forEach(item => {
        item.classList.remove("active");
    });

    document.querySelector('[data-section="dashboard"]')
        ?.classList.add("active");
}

async function showJoinUsSection() {
    $("dashboardSection").style.display = "none";
    $("joinUsSection").style.display = "block";

    $("topbarTitle").textContent = "Join Us";
    $("topbarSubtitle").textContent = "Manage Google Meet training link";

    document.querySelectorAll(".sidebar-nav .nav-item").forEach(item => {
        item.classList.remove("active");
    });

    $("joinUsNav")?.classList.add("active");

    await loadGoogleMeetLink();
}

document.querySelector('[data-section="dashboard"]')
    ?.addEventListener("click", (event) => {
        event.preventDefault();
        showDashboardSection();
        history.replaceState(null, "", location.pathname);
    });

$("joinUsNav")?.addEventListener("click", async (event) => {
    event.preventDefault();

    await showJoinUsSection();

    history.replaceState(null, "", "#joinUsSection");
});

// =====================================
// GOOGLE MEET MESSAGE
// =====================================

function showMeetMessage(message, type = "success") {
    const element = $("googleMeetSettingsMessage");

    if (!element) return;

    element.className = "mt-3 alert alert-" + type;
    element.textContent = message;
}

function clearMeetMessage() {
    const element = $("googleMeetSettingsMessage");

    if (!element) return;

    element.className = "mt-3";
    element.textContent = "";
}

// =====================================
// LOAD GOOGLE MEET LINK
// =====================================

async function loadGoogleMeetLink() {
    const input = $("googleMeetLinkInput");

    if (!input) return;

    clearMeetMessage();

    try {
        const { data, error } = await supabase
            .from("company_settings")
            .select("google_meet_link")
            .eq("id", 1)
            .maybeSingle();

        if (error) throw error;

        input.value = data?.google_meet_link || "";

        meetLinkLoaded = true;

        if (input.value) {
            showMeetMessage(
                "Existing Google Meet link loaded successfully.",
                "success"
            );
        }

    } catch (error) {
        console.error("LOAD GOOGLE MEET ERROR:", error);

        showMeetMessage(
            "Unable to load meeting link: " + error.message,
            "danger"
        );
    }
}

// =====================================
// VALIDATE GOOGLE MEET URL
// =====================================

function validateMeetLink(value) {
    try {
        const url = new URL(value);

        return (
            url.protocol === "https:" &&
            url.hostname === "meet.google.com"
        );

    } catch {
        return false;
    }
}

// =====================================
// SAVE GOOGLE MEET LINK
// =====================================

$("saveGoogleMeetButton")?.addEventListener("click", async () => {

    const input = $("googleMeetLinkInput");
    const button = $("saveGoogleMeetButton");

    const link = input?.value.trim();

    clearMeetMessage();

    if (!link) {
        showMeetMessage("Please enter a Google Meet link.", "warning");
        input?.focus();
        return;
    }

    if (!validateMeetLink(link)) {
        showMeetMessage(
            "Please enter a valid Google Meet URL (https://meet.google.com/...).",
            "warning"
        );
        input?.focus();
        return;
    }

    try {
        button.disabled = true;
        button.innerHTML =
            '<span class="spinner-border spinner-border-sm me-2"></span>Saving...';

        const { data, error } = await supabase
            .from("company_settings")
            .update({
                google_meet_link: link,
                updated_by: currentAdminProfile.id,
                updated_at: new Date().toISOString()
            })
            .eq("id", 1)
            .select("id")
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            throw new Error(
                "Company settings row (id = 1) was not found."
            );
        }

        meetLinkLoaded = true;

        showMeetMessage(
            "Google Meet link saved successfully! Interns can now access the meeting link.",
            "success"
        );

    } catch (error) {
        console.error("SAVE GOOGLE MEET ERROR:", error);

        showMeetMessage(
            "Failed to save link: " + error.message,
            "danger"
        );

    } finally {
        button.disabled = false;
        button.innerHTML =
            '<i class="bi bi-save me-1"></i> Save Meeting Link';
    }
});

// =====================================
// REMOVE GOOGLE MEET LINK
// =====================================

$("removeGoogleMeetButton")?.addEventListener("click", async () => {

    const input = $("googleMeetLinkInput");
    const button = $("removeGoogleMeetButton");

    if (!input?.value.trim()) {
        showMeetMessage("No meeting link is available to remove.", "warning");
        return;
    }

    const confirmed = confirm(
        "Are you sure you want to remove the Google Meet link?"
    );

    if (!confirmed) return;

    clearMeetMessage();

    try {
        button.disabled = true;
        button.innerHTML =
            '<span class="spinner-border spinner-border-sm me-2"></span>Removing...';

        const { data, error } = await supabase
            .from("company_settings")
            .update({
                google_meet_link: null,
                updated_by: currentAdminProfile.id,
                updated_at: new Date().toISOString()
            })
            .eq("id", 1)
            .select("id")
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            throw new Error(
                "Company settings row (id = 1) was not found."
            );
        }

        input.value = "";
        meetLinkLoaded = true;

        showMeetMessage(
            "Google Meet link removed successfully.",
            "success"
        );

    } catch (error) {
        console.error("REMOVE GOOGLE MEET ERROR:", error);

        showMeetMessage(
            "Failed to remove link: " + error.message,
            "danger"
        );

    } finally {
        button.disabled = false;
        button.innerHTML =
            '<i class="bi bi-trash me-1"></i> Remove Link';
    }
});

// =====================================
// LOAD ADMIN DASHBOARD
// =====================================

async function loadAdminDashboard() {
    try {
        showMessage("Loading dashboard...");

        const profile = await getUserProfile();

        console.log("ADMIN PROFILE:", profile);

        if (!profile) {
            window.location.replace("/login.html");
            return;
        }

        if (!profile.is_active) {
            await supabase.auth.signOut();
            window.location.replace("/login.html");
            return;
        }

        if (profile.role !== "admin") {
            window.location.replace("/intern-dashboard.html");
            return;
        }

        currentAdminProfile = profile;

        if ($("adminName")) {
            $("adminName").textContent =
                profile.full_name ||
                profile.login_id ||
                "Administrator";
        }

        if ($("currentDate")) {
            $("currentDate").textContent = formatDate(new Date());
        }

        console.log("========== CRM DASHBOARD DIAGNOSTICS ==========");

        await runDashboardQuery("Intern Count", loadInternCount);
        await runDashboardQuery("Task Count", loadTaskCount);
        await runDashboardQuery("Attendance Count", loadAttendanceCount);
        await runDashboardQuery("Pending Payments", loadPendingPayments);
        await runDashboardQuery("Recent Interns", loadRecentInterns);
        await runDashboardQuery("Recent Submissions", loadRecentSubmissions);

        console.log("========== DIAGNOSTICS COMPLETED ==========");

        showMessage("");

        if (window.location.hash === "#joinUsSection") {
            await showJoinUsSection();
        } else {
            showDashboardSection();
        }

    } catch (error) {
        console.error("Dashboard Initialization Error:", error);

        showMessage(
            "Dashboard Error: " + (error.message || "Unknown error")
        );
    }
}

// =====================================
// TOTAL ACTIVE INTERNS
// =====================================

async function loadInternCount() {
    const { count, error } = await supabase
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq("role", "intern")
        .eq("is_active", true);

    if (error) throw error;

    setCount("totalInterns", count);

    console.log("TOTAL INTERNS:", count);
}

// =====================================
// TOTAL TASKS
// =====================================

async function loadTaskCount() {
    const { count, error } = await supabase
        .from("tasks")
        .select("*", { count: "exact", head: true });

    if (error) throw error;

    setCount("totalTasks", count);

    console.log("TOTAL TASKS:", count);
}

// =====================================
// PRESENT TODAY
// =====================================

async function loadAttendanceCount() {
    const { count, error } = await supabase
        .from("attendance")
        .select("*", { count: "exact", head: true })
        .eq("attendance_date", getTodayDate())
        .eq("status", "present");

    if (error) throw error;

    setCount("presentToday", count);

    console.log("PRESENT TODAY:", count);
}

// =====================================
// PENDING PAYMENTS
// =====================================

async function loadPendingPayments() {
    const { count, error } = await supabase
        .from("payments")
        .select("*", { count: "exact", head: true })
        .eq("status", "pending");

    if (error) throw error;

    setCount("pendingPayments", count);

    console.log("PENDING PAYMENTS:", count);
}

// =====================================
// RECENT INTERNS
// =====================================

async function loadRecentInterns() {
    const tbody = $("recentInterns");

    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id, is_active, created_at")
        .eq("role", "intern")
        .order("created_at", { ascending: false })
        .limit(5);

    if (error) throw error;
    if (!tbody) return;

    if (!data || data.length === 0) {
        showTableMessage(
            "recentInterns",
            "No interns found. Add your first intern.",
            3
        );
        return;
    }

    tbody.innerHTML = data.map(intern => `
        <tr>
            <td>${safeText(intern.full_name || "Intern")}</td>
            <td>${safeText(intern.login_id || "-")}</td>
            <td>
                <span class="status-badge ${
                    intern.is_active ? "verified" : "pending"
                }">
                    ${intern.is_active ? "Active" : "Inactive"}
                </span>
            </td>
        </tr>
    `).join("");

    console.log("RECENT INTERNS:", data);
}

// =====================================
// RECENT TASK SUBMISSIONS
// =====================================

async function loadRecentSubmissions() {
    const tbody = $("recentSubmissions");

    if (!tbody) return;

    // Automatically add Uploaded File heading
    const table = tbody.closest("table");
    const headerRow = table?.querySelector("thead tr");

    if (headerRow && headerRow.cells.length === 4) {
        const heading = document.createElement("th");
        heading.textContent = "Uploaded File";
        headerRow.appendChild(heading);
    }

    const columnCount = headerRow?.cells.length || 5;

    tbody.innerHTML = `
        <tr>
            <td colspan="${columnCount}" class="text-center">
                Loading submissions...
            </td>
        </tr>
    `;

    try {

        // 1. Load submissions
        const { data: submissions, error } = await supabase
            .from("task_submissions")
            .select(`
                id,
                intern_id,
                assignment_id,
                submitted_at,
                status,
                file_path,
                github_url
            `)
            .order("submitted_at", { ascending: false })
            .limit(10);

        if (error) throw error;

        if (!submissions || submissions.length === 0) {
            showTableMessage(
                "recentSubmissions",
                "No task submissions yet.",
                columnCount
            );
            return;
        }

        // 2. Get unique IDs
        const internIds = [
            ...new Set(
                submissions
                    .map(item => item.intern_id)
                    .filter(Boolean)
            )
        ];

        const assignmentIds = [
            ...new Set(
                submissions
                    .map(item => item.assignment_id)
                    .filter(Boolean)
            )
        ];

        // 3. Load intern profiles
        const { data: interns, error: internError } = await supabase
            .from("profiles")
            .select("id, full_name, login_id")
            .in("id", internIds);

        if (internError) throw internError;

        // 4. Load assignments
        const { data: assignments, error: assignmentError } = await supabase
            .from("task_assignments")
            .select("id, task_id")
            .in("id", assignmentIds);

        if (assignmentError) throw assignmentError;

        // 5. Load task titles separately
        const taskIds = [
            ...new Set(
                (assignments || [])
                    .map(item => item.task_id)
                    .filter(Boolean)
            )
        ];

        let tasks = [];

        if (taskIds.length > 0) {
            const { data, error: taskError } = await supabase
                .from("tasks")
                .select("id, title")
                .in("id", taskIds);

            if (taskError) throw taskError;

            tasks = data || [];
        }

        // 6. Create lookup maps
        const internMap = new Map(
            (interns || []).map(item => [item.id, item])
        );

        const assignmentMap = new Map(
            (assignments || []).map(item => [item.id, item])
        );

        const taskMap = new Map(
            tasks.map(item => [item.id, item])
        );

        // 7. Render rows
        const rows = await Promise.all(
            submissions.map(async item => {

                const intern = internMap.get(item.intern_id);
                const assignment = assignmentMap.get(item.assignment_id);
                const task = taskMap.get(assignment?.task_id);

                const internName =
                    intern?.full_name ||
                    intern?.login_id ||
                    "Unknown Intern";

                const taskTitle = task?.title || "Unknown Task";

                const status = item.status || "pending";

                const statusClass = {
                    submitted: "pending",
                    approved: "approved",
                    rejected: "rejected"
                }[status] || "pending";

                let fileHTML = `
                    <span class="text-muted small">
                        No file uploaded
                    </span>
                `;

                // 8. Generate private Storage URLs
                if (item.file_path) {

                    const fileName = item.file_path.split("/").pop();

                    const { data: signedData, error: fileError } =
                        await supabase.storage
                            .from("task-submissions")
                            .createSignedUrl(item.file_path, 600);

                    if (fileError) {

                        console.error(
                            "FILE URL ERROR:",
                            fileError,
                            item.file_path
                        );

                        fileHTML = `
                            <span class="text-danger small">
                                File access unavailable
                            </span>
                        `;

                    } else if (signedData?.signedUrl) {

                        const viewUrl = signedData.signedUrl;

                        const { data: downloadData, error: downloadError } =
                            await supabase.storage
                                .from("task-submissions")
                                .createSignedUrl(
                                    item.file_path,
                                    600,
                                    { download: true }
                                );

                        const downloadUrl =
                            !downloadError && downloadData?.signedUrl
                                ? downloadData.signedUrl
                                : viewUrl;

                        fileHTML = `
                            <div class="d-flex flex-column gap-2">

                                <span class="small fw-semibold">
                                    <i class="bi bi-file-earmark-check me-1"></i>
                                    ${safeText(fileName)}
                                </span>

                                <div class="d-flex flex-wrap gap-2">

                                    <a href="${safeText(viewUrl)}"
                                       target="_blank"
                                       rel="noopener noreferrer"
                                       class="btn btn-sm btn-outline-primary">
                                        <i class="bi bi-eye"></i>
                                        View
                                    </a>

                                    <a href="${safeText(downloadUrl)}"
                                       target="_blank"
                                       rel="noopener noreferrer"
                                       class="btn btn-sm btn-outline-success">
                                        <i class="bi bi-download"></i>
                                        Download
                                    </a>

                                </div>
                            </div>
                        `;
                    }
                }

                return `
                    <tr>

                        <td>
                            <strong>${safeText(internName)}</strong>
                            <br>
                            <small class="text-muted">
                                ${safeText(intern?.login_id || "-")}
                            </small>
                        </td>

                        <td>${safeText(taskTitle)}</td>

                        <td>
                            ${
                                item.submitted_at
                                    ? formatDate(new Date(item.submitted_at))
                                    : "-"
                            }
                        </td>

                        <td>
                            <span class="status-badge ${statusClass}">
                                ${safeText(status)}
                            </span>
                        </td>

                        <td>${fileHTML}</td>

                    </tr>
                `;
            })
        );

        tbody.innerHTML = rows.join("");

        console.log("RECENT SUBMISSIONS:", submissions);

    } catch (error) {

        console.error("LOAD RECENT SUBMISSIONS ERROR:", error);

        showTableMessage(
            "recentSubmissions",
            "Unable to load submissions: " + error.message,
            columnCount
        );
    }
}

// =====================================
// ADMIN LOGOUT
// =====================================

const logoutButton = $("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async (event) => {

        event.preventDefault();

        const confirmLogout = confirm(
            "Are you sure you want to logout?"
        );

        if (!confirmLogout) return;

        try {
            logoutButton.disabled = true;
            logoutButton.innerHTML =
                '<i class="bi bi-hourglass-split"></i>';

            const { error } = await supabase.auth.signOut();

            if (error) throw error;

            window.location.href = "/login.html";

        } catch (error) {
            console.error("LOGOUT ERROR:", error);

            alert("Logout failed: " + error.message);

            logoutButton.disabled = false;
            logoutButton.innerHTML =
                '<i class="bi bi-box-arrow-right"></i>';
        }
    });
}

// =====================================
// MOBILE SIDEBAR
// =====================================

$("menuToggle")?.addEventListener("click", () => {
    $("sidebar")?.classList.toggle("open");
});

// =====================================
// INITIALIZE DASHBOARD
// =====================================

loadAdminDashboard();
