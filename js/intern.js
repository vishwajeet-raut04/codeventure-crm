
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

const $ = (id) => document.getElementById(id);

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function safeText(value) {
    const element = document.createElement("span");
    element.textContent = value ?? "";
    return element.innerHTML;
}

function setText(id, value) {
    const element = $(id);
    if (element) element.textContent = value;
}

function formatDate(date) {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

// ==========================================
// SIDEBAR - KEEP ALL LINKS VISIBLE
// ==========================================

function initializeSidebar() {
    const sidebar = $("sidebar");
    const menuToggle = $("menuToggle");
    const logoutButton = $("logoutButton");

    if (!sidebar) return;

    // Keep all navigation links visible.
    const navItems = sidebar.querySelectorAll(".nav-item");

    navItems.forEach(item => {
        item.style.display = "flex";
        item.style.visibility = "visible";
        item.style.opacity = "1";
    });

    // Ensure My Exams link exists.
    const navContainer = sidebar.querySelector(".sidebar-nav");

    if (navContainer) {
        const examsLink = [...navContainer.querySelectorAll(".nav-item")]
            .find(link => {
                return link.getAttribute("href")?.includes("exams.html");
            });

        if (!examsLink) {
            const tasksLink = [...navContainer.querySelectorAll(".nav-item")]
                .find(link => link.getAttribute("href")?.includes("tasks.html"));

            const examsItem = document.createElement("a");

            examsItem.href = "./intern-pages/exams.html";
            examsItem.className = "nav-item";
            examsItem.innerHTML = `
                <i class="bi bi-journal-check"></i>
                <span>My Exams</span>
            `;

            if (tasksLink) {
                tasksLink.insertAdjacentElement("afterend", examsItem);
            } else {
                navContainer.appendChild(examsItem);
            }
        }
    }

    // Mobile menu
    menuToggle?.addEventListener("click", () => {
        sidebar.classList.toggle("open");
    });

    // Logout
    logoutButton?.addEventListener("click", async () => {
        try {
            await logout();
            window.location.replace("./index.html");
        } catch (error) {
            console.error("LOGOUT ERROR:", error);
            alert("Unable to logout. Please try again.");
        }
    });
}

// ==========================================
// INTERN DASHBOARD INITIALIZATION
// ==========================================

async function loadInternDashboard() {
    try {
        const profile = await getCurrentProfile();

        if (!profile) {
            window.location.replace("./login.html");
            return;
        }

        if (profile.role !== "intern" || !profile.is_active) {
            if (profile.role === "admin") {
                window.location.replace("./admin-dashboard.html");
            } else {
                window.location.replace("./login.html");
            }
            return;
        }

        const displayName = profile.login_id || "Intern";

        setText("internName", displayName);
        setText("welcomeName", displayName);
        setText("internAvatar", displayName.charAt(0).toUpperCase());
        setText("topbarAvatar", displayName.charAt(0).toUpperCase());
        setText("currentDate", formatDate(new Date()));

        initializeSidebar();

        await Promise.all([
            loadTaskStatistics(profile.id),
            loadAttendanceStatistics(profile.id),
            loadCertificateCount(profile.id),
            loadRecentTasks(profile.id),
            loadPaymentSummary(profile.id),
            loadGoogleMeetLink()
        ]);

        console.log("INTERN DASHBOARD LOADED SUCCESSFULLY");

    } catch (error) {
        console.error("INTERN DASHBOARD ERROR:", error);

        const message = $("dashboardMessage");

        if (message) {
            message.textContent =
                error.message || "Unable to load your dashboard.";
        }
    }
}

// ==========================================
// GOOGLE MEET LINK
// ==========================================

async function loadGoogleMeetLink() {
    const joinButton = $("internJoinMeetingButton");
    const message = $("internMeetMessage");

    if (!joinButton || !message) return;

    joinButton.style.display = "none";
    message.textContent = "Loading meeting link...";

    const { data, error } = await supabase
        .from("company_settings")
        .select("google_meet_link")
        .eq("id", 1)
        .maybeSingle();

    if (error) throw error;

    const meetingLink = data?.google_meet_link?.trim();

    if (!meetingLink) {
        message.textContent = "Meeting link has not been added by Admin yet.";
        return;
    }

    try {
        const url = new URL(meetingLink);

        if (
            url.protocol !== "https:" ||
            url.hostname !== "meet.google.com"
        ) {
            throw new Error("Invalid Google Meet URL");
        }

        joinButton.href = url.href;
        joinButton.style.display = "inline-block";
        message.textContent = "Your Google Meet session link is ready.";

    } catch (error) {
        console.error("INVALID GOOGLE MEET LINK:", error);
        message.textContent =
            "The meeting link is invalid. Please contact Admin.";
    }
}

// ==========================================
// TASK STATISTICS
// ==========================================

async function loadTaskStatistics(internId) {
    const { count: assigned, error: assignedError } =
        await supabase
            .from("task_assignments")
            .select("*", { count: "exact", head: true })
            .eq("intern_id", internId);

    if (assignedError) throw assignedError;

    const { count: completed, error: completedError } =
        await supabase
            .from("task_submissions")
            .select("*", { count: "exact", head: true })
            .eq("intern_id", internId)
            .eq("status", "approved");

    if (completedError) throw completedError;

    setText("assignedTasks", assigned ?? 0);
    setText("completedTasks", completed ?? 0);
}

// ==========================================
// ATTENDANCE STATISTICS
// ==========================================

async function loadAttendanceStatistics(internId) {
    const { data, error } = await supabase
        .from("attendance")
        .select("attendance_date, status")
        .eq("intern_id", internId);

    if (error) throw error;

    const records = data || [];

    let presentDays = 0;
    let absentDays = 0;
    let holidayDays = 0;
    let leaveDays = 0;

    records.forEach(record => {
        if (!record.attendance_date) return;

        const date = new Date(record.attendance_date + "T00:00:00");

        if (isNaN(date.getTime())) return;

        const dayOfWeek = date.getDay();

        if (dayOfWeek === 0 || dayOfWeek === 6) return;

        switch (record.status) {
            case "present":
                presentDays++;
                break;
            case "absent":
                absentDays++;
                break;
            case "holiday":
                holidayDays++;
                break;
            case "leave":
                leaveDays++;
                break;
        }
    });

    const totalClassDays = presentDays + absentDays;

    const progress = totalClassDays > 0
        ? (presentDays / totalClassDays) * 100
        : 0;

    const roundedProgress = Number(progress.toFixed(2));

    setText("presentDays", presentDays);
    setText("absentDays", absentDays);
    setText("holidayDays", holidayDays);
    setText("leaveDays", leaveDays);
    setText("totalClassDays", `${totalClassDays} Total Class Days`);
    setText("attendanceProgress", roundedProgress);
    setText("attendanceProgressLabel", `${roundedProgress}%`);

    const progressBar = $("attendanceProgressBar");

    if (progressBar) {
        progressBar.style.width = `${roundedProgress}%`;
        progressBar.setAttribute("aria-valuenow", roundedProgress);
    }
}

// ==========================================
// CERTIFICATE COUNT
// ==========================================

async function loadCertificateCount(internId) {
    const { count, error } = await supabase
        .from("certificates")
        .select("*", { count: "exact", head: true })
        .eq("intern_id", internId)
        .eq("status", "issued");

    if (error) throw error;

    setText("certificateCount", count ?? 0);
}

// ==========================================
// RECENT TASKS
// ==========================================

async function loadRecentTasks(internId) {
    const tbody = $("myRecentTasks");

    if (!tbody) return;

    const { data, error } = await supabase
        .from("task_assignments")
        .select(`
            id,
            status,
            task_id,
            tasks:task_id (
                title,
                deadline
            )
        `)
        .eq("intern_id", internId)
        .order("updated_at", { ascending: false })
        .limit(5);

    if (error) throw error;

    if (!data || data.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="3" class="text-center text-muted">
                    No tasks assigned.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = data.map(item => {
        const task = item.tasks || {};
        const status = item.status || "assigned";

        return `
            <tr>
                <td>${safeText(task.title || "Task")}</td>
                <td>${formatDate(task.deadline)}</td>
                <td>
                    <span class="status-badge ${safeText(status)}">
                        ${safeText(status)}
                    </span>
                </td>
            </tr>
        `;
    }).join("");
}

// ==========================================
// PAYMENT SUMMARY
// ==========================================

async function loadPaymentSummary(internId) {
    const summary = $("myPaymentSummary");
    const table = $("myPaymentsTable");

    if (!summary && !table) return;

    const { data, error } = await supabase
        .from("payments")
        .select(`
            fee_type,
            amount,
            payment_date,
            transaction_reference,
            status,
            remarks,
            created_at
        `)
        .eq("intern_id", internId)
        .order("created_at", { ascending: false })
        .limit(5);

    if (error) throw error;

    const payments = data || [];

    const paidAmount = payments
        .filter(payment => payment.status === "verified")
        .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

    const pendingAmount = payments
        .filter(payment => payment.status === "pending")
        .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);

    if (summary) {
        summary.innerHTML = `
            <div class="row g-3">
                <div class="col-md-6">
                    <div class="p-3 bg-light rounded">
                        <small class="text-muted">Paid Amount</small>
                        <h4 class="text-success mb-0">
                            ₹${paidAmount.toLocaleString("en-IN")}
                        </h4>
                    </div>
                </div>

                <div class="col-md-6">
                    <div class="p-3 bg-light rounded">
                        <small class="text-muted">Pending Amount</small>
                        <h4 class="text-warning mb-0">
                            ₹${pendingAmount.toLocaleString("en-IN")}
                        </h4>
                    </div>
                </div>
            </div>
        `;
    }

    if (!table) return;

    if (payments.length === 0) {
        table.innerHTML = `
            <tr>
                <td colspan="5" class="text-center text-muted">
                    No payment records found.
                </td>
            </tr>
        `;
        return;
    }

    table.innerHTML = payments.map(payment => `
        <tr>
            <td>${safeText(payment.fee_type || "-")}</td>
            <td>
                ₹${Number(payment.amount || 0).toLocaleString("en-IN")}
            </td>
            <td>${formatDate(payment.payment_date)}</td>
            <td>
                <span class="badge ${
                    payment.status === "verified"
                        ? "bg-success"
                        : payment.status === "pending"
                            ? "bg-warning text-dark"
                            : "bg-danger"
                }">
                    ${safeText(payment.status || "-")}
                </span>
            </td>
            <td>${safeText(payment.remarks || "-")}</td>
        </tr>
    `).join("");
}

// ==========================================
// START DASHBOARD
// ==========================================

loadInternDashboard();
