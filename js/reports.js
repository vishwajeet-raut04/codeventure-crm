
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM - REPORTS & ANALYTICS
// ==========================================

const $ = (id) => document.getElementById(id);

let currentAdmin = null;
let reportData = [];
let currentReportType = "interns";

const reportConfig = {
    interns: {
        table: "profiles",
        title: "Intern Report",
        columns: ["full_name", "login_id", "email", "is_active", "created_at"]
    },
    attendance: {
        table: "lecture_attendance",
        title: "Attendance Report",
        columns: ["intern_name", "login_at", "logout_at", "duration", "status"]
    },
    tasks: {
        table: "task_submissions",
        title: "Task Report",
        columns: ["intern_name", "task_name", "status", "submitted_at", "marks"]
    },
    payments: {
        table: "payments",
        title: "Payment Report",
        columns: ["intern_name", "amount", "payment_status", "payment_date", "created_at"]
    },
    certificates: {
        table: "certificates",
        title: "Certificate Report",
        columns: ["intern_name", "certificate_number", "certificate_type", "issued_at", "created_at"]
    }
};

const fieldLabels = {
    full_name: "Intern Name",
    login_id: "Login ID",
    email: "Email",
    is_active: "Active",
    created_at: "Created Date",
    intern_name: "Intern Name",
    login_at: "Login Time",
    logout_at: "Logout Time",
    duration: "Duration",
    status: "Status",
    task_name: "Task",
    submitted_at: "Submitted At",
    marks: "Marks",
    amount: "Amount",
    payment_status: "Payment Status",
    payment_date: "Payment Date",
    certificate_number: "Certificate Number",
    certificate_type: "Certificate Type",
    issued_at: "Issued At"
};

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", initializeReports);

async function initializeReports() {
    try {
        currentAdmin = await getCurrentProfile();

        if (!currentAdmin || currentAdmin.role !== "admin" || !currentAdmin.is_active) {
            window.location.href = "../login.html";
            return;
        }

        $("logoutButton")?.addEventListener("click", logout);

        $("menuToggle")?.addEventListener("click", () => {
            document.querySelector(".sidebar")?.classList.toggle("active");
        });

        $("reportForm")?.addEventListener("submit", generateReport);
        $("exportCsvButton")?.addEventListener("click", exportCSV);
        $("printReportButton")?.addEventListener("click", printReport);

        $("clearReportButton")?.addEventListener("click", clearReport);

        await loadStatistics();
        await generateReport();

    } catch (error) {
        console.error("Reports initialization error:", error);
        showMessage("Unable to initialize reports. Please refresh the page.", true);
    }
}

// ==========================================
// HELPERS
// ==========================================

function showMessage(message, isError = false) {
    const element = $("reportMessage");
    if (!element) return;

    element.textContent = message;
    element.className = isError
        ? "small text-danger mt-2 mb-0"
        : "small text-muted mt-2 mb-0";
}

function escapeHTML(value) {
    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return String(value);

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getDateValue(row) {
    return (
        row.created_at ||
        row.login_at ||
        row.submitted_at ||
        row.payment_date ||
        row.issued_at ||
        row.certificate_date ||
        row.attendance_date ||
        row.date ||
        null
    );
}

function getStatus(row) {
    return String(
        row.payment_status ||
        row.status ||
        row.task_status ||
        ""
    ).toLowerCase();
}

function getAmount(row) {
    return Number(
        row.amount ??
        row.payment_amount ??
        row.fee_amount ??
        row.paid_amount ??
        0
    );
}

function formatDuration(start, end) {
    if (!start) return "-";

    const startTime = new Date(start).getTime();
    const endTime = end ? new Date(end).getTime() : Date.now();

    if (!Number.isFinite(startTime) || endTime < startTime) return "-";

    const minutes = Math.floor((endTime - startTime) / 60000);
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    return `${hours}h ${remainingMinutes}m`;
}

function getDateRange() {
    return {
        from: $("reportFromDate")?.value || "",
        to: $("reportToDate")?.value || ""
    };
}

function filterByDate(rows) {
    const { from, to } = getDateRange();

    return rows.filter(row => {
        const dateValue = getDateValue(row);

        if (!dateValue) return !from && !to;

        const date = new Date(dateValue);

        if (Number.isNaN(date.getTime())) return true;

        const dateOnly = date.toISOString().slice(0, 10);

        if (from && dateOnly < from) return false;
        if (to && dateOnly > to) return false;

        return true;
    });
}

function getInternName(row, profiles) {
    const internId = row.intern_id || row.profile_id || row.user_id;

    const intern = profiles.find(profile => profile.id === internId);

    return (
        row.intern_name ||
        row.full_name ||
        intern?.full_name ||
        intern?.login_id ||
        "Unknown Intern"
    );
}

// ==========================================
// LOAD DATA
// ==========================================

async function fetchTable(tableName) {
    const { data, error } = await supabase
        .from(tableName)
        .select("*");

    if (error) {
        console.error(`${tableName} loading error:`, error);
        return [];
    }

    return data || [];
}

async function loadAllData() {
    const [
        profiles,
        submissions,
        attendance,
        payments,
        certificates
    ] = await Promise.all([
        fetchTable("profiles"),
        fetchTable("task_submissions"),
        fetchTable("lecture_attendance"),
        fetchTable("payments"),
        fetchTable("certificates")
    ]);

    return {
        profiles: profiles.filter(profile => profile.role === "intern"),
        submissions,
        attendance,
        payments,
        certificates
    };
}

// ==========================================
// STATISTICS
// ==========================================

async function loadStatistics() {
    try {
        const data = await loadAllData();

        const completedTasks = data.submissions.filter(row => {
            const status = getStatus(row);
            return ["completed", "approved", "verified"].includes(status);
        });

        const verifiedPayments = data.payments.filter(row => {
            const status = getStatus(row);
            return ["verified", "paid", "completed", "success"].includes(status);
        });

        const totalAmount = verifiedPayments.reduce(
            (sum, row) => sum + getAmount(row),
            0
        );

        if ($("reportTotalInterns")) {
            $("reportTotalInterns").textContent = data.profiles.length;
        }

        if ($("reportCompletedTasks")) {
            $("reportCompletedTasks").textContent = completedTasks.length;
        }

        if ($("reportAttendanceRecords")) {
            $("reportAttendanceRecords").textContent = data.attendance.length;
        }

        if ($("reportVerifiedPayments")) {
            $("reportVerifiedPayments").textContent =
                "₹" + totalAmount.toLocaleString("en-IN");
        }

    } catch (error) {
        console.error("Statistics error:", error);
        showMessage("Unable to load report statistics.", true);
    }
}

// ==========================================
// GENERATE REPORT
// ==========================================

async function generateReport(event) {
    if (event) event.preventDefault();

    const type = $("reportType")?.value || "interns";

    currentReportType = type;

    const config = reportConfig[type];

    if (!config) {
        showMessage("Invalid report type.", true);
        return;
    }

    const button = $("generateReportButton");

    if (button) {
        button.disabled = true;
        button.innerHTML =
            '<span class="spinner-border spinner-border-sm me-1"></span> Generating...';
    }

    try {
        const data = await loadAllData();

        let rows = [];

        switch (type) {
            case "interns":
                rows = data.profiles;
                break;

            case "attendance":
                rows = data.attendance.map(row => ({
                    ...row,
                    intern_name: getInternName(row, data.profiles),
                    duration: formatDuration(row.login_at, row.logout_at),
                    status: row.logout_at ? "Completed" : "Active"
                }));
                break;

            case "tasks":
                rows = data.submissions.map(row => ({
                    ...row,
                    intern_name: getInternName(row, data.profiles),
                    task_name:
                        row.task_name ||
                        row.title ||
                        row.task_title ||
                        row.task_id ||
                        "-"
                }));
                break;

            case "payments":
                rows = data.payments.map(row => ({
                    ...row,
                    intern_name: getInternName(row, data.profiles)
                }));
                break;

            case "certificates":
                rows = data.certificates.map(row => ({
                    ...row,
                    intern_name: getInternName(row, data.profiles)
                }));
                break;
        }

        reportData = filterByDate(rows);

        renderReport(config, reportData);

        showMessage(
            `${config.title} generated successfully. ${reportData.length} record(s) found.`
        );

    } catch (error) {
        console.error("Generate report error:", error);
        showMessage("Report generation failed. Check console for details.", true);
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML =
                '<i class="bi bi-bar-chart-line me-1"></i> Generate';
        }
    }
}

// ==========================================
// RENDER REPORT TABLE
// ==========================================

function renderReport(config, rows) {
    const head = $("reportTableHead");
    const body = $("reportTableBody");

    if (!head || !body) return;

    const columns = config.columns;

    head.innerHTML = `
        <tr>
            <th>#</th>
            ${columns.map(column => `
                <th>${escapeHTML(fieldLabels[column] || column)}</th>
            `).join("")}
        </tr>
    `;

    if (!rows.length) {
        body.innerHTML = `
            <tr>
                <td colspan="${columns.length + 1}"
                    class="text-center text-muted py-4">
                    <i class="bi bi-inbox fs-3 d-block mb-2"></i>
                    No records found for this report.
                </td>
            </tr>
        `;
        return;
    }

    body.innerHTML = rows.map((row, index) => `
        <tr>
            <td>${index + 1}</td>
            ${columns.map(column => {
                let value = row[column];

                if (column === "created_at" ||
                    column === "login_at" ||
                    column === "logout_at" ||
                    column === "submitted_at" ||
                    column === "payment_date" ||
                    column === "issued_at") {
                    value = formatDate(value);
                }

                if (column === "is_active") {
                    value = row.is_active ? "Active" : "Inactive";
                }

                if (column === "amount") {
                    value = "₹" + getAmount(row).toLocaleString("en-IN");
                }

                if (column === "payment_status" || column === "status") {
                    value = value || "-";
                }

                return `<td>${escapeHTML(value ?? "-")}</td>`;
            }).join("")}
        </tr>
    `).join("");
}

// ==========================================
// EXPORT CSV
// ==========================================

function exportCSV() {
    if (!reportData.length) {
        showMessage("Generate a report before exporting CSV.", true);
        return;
    }

    const config = reportConfig[currentReportType];
    const columns = config.columns;

    const headers = ["#", ...columns.map(column =>
        fieldLabels[column] || column
    )];

    const csvRows = [
        headers,
        ...reportData.map((row, index) => [
            index + 1,
            ...columns.map(column => {
                let value = row[column];

                if (column === "amount") {
                    value = getAmount(row);
                }

                if (column === "duration" && !value) {
                    value = formatDuration(row.login_at, row.logout_at);
                }

                return value ?? "";
            })
        ])
    ];

    const csvContent = csvRows.map(row =>
        row.map(value =>
            `"${String(value).replaceAll('"', '""')}"`
        ).join(",")
    ).join("\n");

    const blob = new Blob(
        ["\uFEFF" + csvContent],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `CodeVenture_${currentReportType}_Report.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);

    showMessage("CSV report exported successfully.");
}

// ==========================================
// PRINT / PDF
// ==========================================

function printReport() {
    if (!reportData.length) {
        showMessage("Generate a report before printing.", true);
        return;
    }

    const config = reportConfig[currentReportType];

    const columns = config.columns;

    const tableHead = columns.map(column =>
        `<th>${escapeHTML(fieldLabels[column] || column)}</th>`
    ).join("");

    const tableRows = reportData.map(row => `
        <tr>
            ${columns.map(column => {
                let value = row[column];

                if (column === "created_at" ||
                    column === "login_at" ||
                    column === "logout_at" ||
                    column === "submitted_at" ||
                    column === "payment_date" ||
                    column === "issued_at") {
                    value = formatDate(value);
                }

                if (column === "amount") {
                    value = "₹" + getAmount(row).toLocaleString("en-IN");
                }

                return `<td>${escapeHTML(value ?? "-")}</td>`;
            }).join("")}
        </tr>
    `).join("");

    const printWindow = window.open("", "_blank");

    if (!printWindow) {
        showMessage("Please allow pop-ups to print the report.", true);
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>${escapeHTML(config.title)} - CodeVenture</title>
            <style>
                body {
                    font-family: Arial, sans-serif;
                    padding: 25px;
                    color: #222;
                }

                h2 {
                    margin-bottom: 5px;
                }

                p {
                    color: #666;
                }

                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-top: 20px;
                }

                th, td {
                    border: 1px solid #ddd;
                    padding: 9px;
                    text-align: left;
                    font-size: 12px;
                }

                th {
                    background: #f2f4f8;
                }

                @media print {
                    button {
                        display: none;
                    }
                }
            </style>
        </head>
        <body>
            <h2>CODEVENTURE</h2>
            <h3>${escapeHTML(config.title)}</h3>
            <p>Generated on: ${escapeHTML(new Date().toLocaleString("en-IN"))}</p>
            <p>Total Records: ${reportData.length}</p>

            <table>
                <thead><tr>${tableHead}</tr></thead>
                <tbody>${tableRows}</tbody>
            </table>

            <script>
                window.onload = function() {
                    window.print();
                };
            <\/script>
        </body>
        </html>
    `);

    printWindow.document.close();
}

// ==========================================
// CLEAR REPORT
// ==========================================

function clearReport() {
    reportData = [];

    if ($("reportTableHead")) {
        $("reportTableHead").innerHTML = `
            <tr>
                <th>Report</th>
                <th>Generate a report to view data</th>
            </tr>
        `;
    }

    if ($("reportTableBody")) {
        $("reportTableBody").innerHTML = `
            <tr>
                <td colspan="2" class="text-center text-muted py-4">
                    No report generated yet.
                </td>
            </tr>
        `;
    }

    showMessage("Report cleared.");
}
