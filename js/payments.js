
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ======================================
// CODEVENTURE CRM - PAYMENT MANAGEMENT
// ======================================

const $ = (id) => document.getElementById(id);

const PAYMENT_BUCKET = "payment-screenshots";
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const INTERNSHIP_FEE = 5500;

let adminProfile = null;
let payments = [];
let interns = [];

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(
        value.length === 10 ? `${value}T00:00:00` : value
    );

    if (isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatAmount(amount) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2
    }).format(Number(amount) || 0);
}

function showMessage(message, type = "info") {
    const element = $("paymentMessage");
    if (!element) return;

    element.textContent = message;
    element.className = `alert alert-${type}`;
}

function clearMessage() {
    const element = $("paymentMessage");
    if (!element) return;

    element.textContent = "";
    element.className = "d-none";
}

function getModal(id) {
    const element = $(id);

    if (!element || !window.bootstrap?.Modal) return null;

    return window.bootstrap.Modal.getOrCreateInstance(element);
}

function statusBadge(status) {
    const colors = {
        verified: "success",
        pending: "warning",
        rejected: "danger"
    };

    const color = colors[status] || "secondary";

    return `<span class="badge text-bg-${color}">
        ${escapeHTML(status || "pending").toUpperCase()}
    </span>`;
}

function paymentTypeLabel(type) {
    const labels = {
        internship_fee: "Internship Fee",
        registration_fee: "Registration Fee",
        other: "Other"
    };

    return labels[type] || type || "-";
}

// ======================================
// ADMIN AUTHENTICATION
// ======================================

async function verifyAdmin() {
    adminProfile = await getCurrentProfile();

    if (!adminProfile) {
        window.location.replace("../login.html");
        return false;
    }

    if (
        adminProfile.role !== "admin" ||
        adminProfile.is_active === false
    ) {
        window.location.replace("../intern-dashboard.html");
        return false;
    }

    return true;
}

// ======================================
// LOAD INTERNS
// ======================================

async function loadInterns() {
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id")
        .eq("role", "intern")
        .eq("is_active", true)
        .order("full_name");

    if (error) throw error;

    interns = data || [];

    const select = $("paymentIntern");
    if (!select) return;

    select.innerHTML = `
        <option value="">Select Intern</option>
        ${interns.map(intern => `
            <option value="${escapeHTML(intern.id)}">
                ${escapeHTML(intern.full_name || intern.login_id)}
                (${escapeHTML(intern.login_id || "")})
            </option>
        `).join("")}
    `;
}

// ======================================
// LOAD PAYMENTS
// ======================================

async function loadPayments() {
    clearMessage();

    const tbody = $("paymentTableBody");

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center">Loading payments...</td>
            </tr>
        `;
    }

    const { data, error } = await supabase
        .from("payments")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) throw error;

    payments = data || [];

    renderPayments();
    updateStatistics();
    updateFinancialOverview();
}

// ======================================
// FINANCIAL OVERVIEW
// ======================================

function updateFinancialOverview() {

    // Expected fees = Active interns x ₹5,500
    const totalExpected = interns.length * INTERNSHIP_FEE;

    // Only verified payments count as received.
    const totalReceived = payments
        .filter(payment => payment.status === "verified")
        .reduce((sum, payment) => {
            return sum + (Number(payment.amount) || 0);
        }, 0);

    // Pending payments waiting for admin verification.
    const totalPending = payments
        .filter(payment => payment.status === "pending")
        .reduce((sum, payment) => {
            return sum + (Number(payment.amount) || 0);
        }, 0);

    // Remaining balance after verified payments.
    const remainingBalance = Math.max(
        0,
        totalExpected - totalReceived
    );

    if ($("totalExpectedFees")) {
        $("totalExpectedFees").textContent =
            formatAmount(totalExpected);
    }

    if ($("totalReceivedAmount")) {
        $("totalReceivedAmount").textContent =
            formatAmount(totalReceived);
    }

    if ($("pendingPaymentAmount")) {
        $("pendingPaymentAmount").textContent =
            formatAmount(totalPending);
    }

    if ($("remainingBalance")) {
        $("remainingBalance").textContent =
            formatAmount(remainingBalance);
    }

    renderInternPaymentSummary();
}

// ======================================
// INTERN-WISE PAYMENT SUMMARY
// ======================================

function renderInternPaymentSummary() {
    const tbody = $("internPaymentSummary");

    if (!tbody) return;

    if (!interns.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-muted py-4">
                    No active interns found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = interns.map(intern => {

        const internPayments = payments.filter(
            payment => payment.intern_id === intern.id
        );

        // Verified amount paid by this intern.
        const paidAmount = internPayments
            .filter(payment => payment.status === "verified")
            .reduce((sum, payment) => {
                return sum + (Number(payment.amount) || 0);
            }, 0);

        // Pending amount waiting for verification.
        const pendingAmount = internPayments
            .filter(payment => payment.status === "pending")
            .reduce((sum, payment) => {
                return sum + (Number(payment.amount) || 0);
            }, 0);

        // Remaining amount after verified payments.
        const remainingAmount = Math.max(
            0,
            INTERNSHIP_FEE - paidAmount
        );

        let paymentStatus = "Unpaid";
        let statusClass = "text-danger";

        if (paidAmount >= INTERNSHIP_FEE) {
            paymentStatus = "Paid";
            statusClass = "text-success";
        } else if (paidAmount > 0) {
            paymentStatus = "Partially Paid";
            statusClass = "text-primary";
        }

        return `
            <tr>
                <td class="fw-semibold">
                    ${escapeHTML(intern.full_name || "-")}
                </td>

                <td>
                    ${escapeHTML(intern.login_id || "-")}
                </td>

                <td>
                    ${formatAmount(INTERNSHIP_FEE)}
                </td>

                <td class="text-success fw-semibold">
                    ${formatAmount(paidAmount)}
                </td>

                <td class="text-warning">
                    ${formatAmount(pendingAmount)}
                </td>

                <td class="text-danger fw-semibold">
                    ${formatAmount(remainingAmount)}
                </td>

                <td>
                    <span class="${statusClass} fw-semibold">
                        ${paymentStatus}
                    </span>
                </td>
            </tr>
        `;

    }).join("");
}

// ======================================
// RENDER PAYMENT RECORDS
// ======================================

function renderPayments() {
    const tbody = $("paymentTableBody");
    if (!tbody) return;

    const search = ($("paymentSearch")?.value || "").toLowerCase();
    const filter = $("paymentStatusFilter")?.value || "";

    const filtered = payments.filter(payment => {
        const intern = interns.find(item => item.id === payment.intern_id);

        const name = intern?.full_name || intern?.login_id || "";

        const matchesSearch =
            name.toLowerCase().includes(search) ||
            String(payment.transaction_reference || "").toLowerCase().includes(search);

        const matchesStatus = !filter || payment.status === filter;

        return matchesSearch && matchesStatus;
    });

    if (!filtered.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-muted py-4">
                    No payments found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map(payment => {
        const intern = interns.find(item => item.id === payment.intern_id);
        const internName = intern?.full_name || intern?.login_id || "Intern";

        return `
            <tr>
                <td>${escapeHTML(internName)}</td>

                <td>${escapeHTML(paymentTypeLabel(payment.fee_type))}</td>

                <td>${formatAmount(payment.amount)}</td>

                <td>${formatDate(payment.payment_date)}</td>

                <td>
                    ${escapeHTML(payment.transaction_reference || "-")}
                </td>

                <td>${statusBadge(payment.status)}</td>

                <td>
                    <button class="btn btn-sm btn-outline-primary"
                        onclick="editPayment('${escapeHTML(payment.id)}')">
                        <i class="bi bi-pencil"></i>
                    </button>

                    <button class="btn btn-sm btn-outline-info"
                        onclick="reviewPayment('${escapeHTML(payment.id)}')">
                        <i class="bi bi-eye"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}

// ======================================
// PAYMENT STATISTICS
// ======================================

function updateStatistics() {
    const total = payments.length;

    const verified = payments.filter(
        p => p.status === "verified"
    ).length;

    const pending = payments.filter(
        p => p.status === "pending"
    ).length;

    const rejected = payments.filter(
        p => p.status === "rejected"
    ).length;

    if ($("totalPayments"))
        $("totalPayments").textContent = total;

    if ($("verifiedPayments"))
        $("verifiedPayments").textContent = verified;

    if ($("pendingPayments"))
        $("pendingPayments").textContent = pending;

    if ($("rejectedPayments"))
        $("rejectedPayments").textContent = rejected;
}

// ======================================
// OPEN ADD PAYMENT MODAL
// ======================================

function openAddPayment() {
    $("paymentForm")?.reset();

    if ($("paymentId")) $("paymentId").value = "";

    if ($("paymentStatus")) {
        $("paymentStatus").value = "pending";
    }

    getModal("paymentModal")?.show();
}

// ======================================
// EDIT PAYMENT
// ======================================

window.editPayment = function (id) {
    const payment = payments.find(item => item.id === id);
    if (!payment) return;

    $("paymentId").value = payment.id;
    $("paymentIntern").value = payment.intern_id;
    $("paymentType").value = payment.fee_type;
    $("paymentAmount").value = payment.amount;
    $("paymentDate").value = payment.payment_date || "";
    $("paymentReference").value =
        payment.transaction_reference || "";
    $("paymentStatus").value = payment.status;

    getModal("paymentModal")?.show();
};

// ======================================
// SAVE PAYMENT
// ======================================

async function savePayment(event) {
    event.preventDefault();

    const button = $("savePaymentButton");
    const oldText = button?.innerHTML;

    try {
        if (button) {
            button.disabled = true;
            button.innerHTML = "Saving...";
        }

        const id = $("paymentId").value;
        const internId = $("paymentIntern").value;
        const file = $("paymentScreenshot")?.files?.[0];

        if (!internId) {
            throw new Error("Please select an intern.");
        }

        if (file && file.size > MAX_FILE_SIZE) {
            throw new Error("Screenshot must be below 5 MB.");
        }

        let screenshotPath = null;

        if (file) {
            const extension = file.name.split(".").pop();
            const fileName = `${Date.now()}.${extension}`;
            const path = `${internId}/${fileName}`;

            const { error: uploadError } = await supabase.storage
                .from(PAYMENT_BUCKET)
                .upload(path, file, {
                    upsert: false
                });

            if (uploadError) throw uploadError;

            screenshotPath = path;
        }

        const status = $("paymentStatus").value;

        const payload = {
            intern_id: internId,
            fee_type: $("paymentType").value,
            amount: Number($("paymentAmount").value),
            payment_date: $("paymentDate").value || null,
            transaction_reference:
                $("paymentReference").value.trim() || null,
            status,
            verified_by: status === "verified" ? adminProfile.id : null,
            verified_at: status === "verified"
                ? new Date().toISOString()
                : null
        };

        if (screenshotPath) {
            payload.screenshot_path = screenshotPath;
        }

        let query;

        if (id) {
            query = supabase
                .from("payments")
                .update(payload)
                .eq("id", id);
        } else {
            query = supabase
                .from("payments")
                .insert(payload);
        }

        const { error } = await query;

        if (error) throw error;

        getModal("paymentModal")?.hide();

        $("paymentForm")?.reset();

        showMessage("Payment saved successfully.", "success");

        await loadPayments();

    } catch (error) {
        console.error("SAVE PAYMENT ERROR:", error);
        showMessage(error.message || "Unable to save payment.", "danger");

    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = oldText || "Save Payment";
        }
    }
}

// ======================================
// REVIEW PAYMENT
// ======================================

window.reviewPayment = async function (id) {
    const payment = payments.find(item => item.id === id);
    if (!payment) return;

    const intern = interns.find(item => item.id === payment.intern_id);
    const internName = intern?.full_name || intern?.login_id || "Intern";

    $("reviewPaymentId").value = payment.id;

    $("paymentReviewDetails").innerHTML = `
        <div class="mb-2">
            <strong>Intern:</strong> ${escapeHTML(internName)}
        </div>
        <div class="mb-2">
            <strong>Amount:</strong> ${formatAmount(payment.amount)}
        </div>
        <div class="mb-2">
            <strong>Type:</strong> ${escapeHTML(paymentTypeLabel(payment.fee_type))}
        </div>
        <div class="mb-2">
            <strong>Date:</strong> ${formatDate(payment.payment_date)}
        </div>
        <div class="mb-2">
            <strong>Reference:</strong>
            ${escapeHTML(payment.transaction_reference || "-")}
        </div>
        <div class="mb-2">
            <strong>Current Status:</strong> ${statusBadge(payment.status)}
        </div>
        <div id="paymentReceiptLink" class="mt-3"></div>
    `;

    $("paymentReviewStatus").value = payment.status;
    $("paymentReviewRemarks").value = payment.remarks || "";

    const receiptContainer = $("paymentReceiptLink");

    if (payment.screenshot_path && receiptContainer) {
        const { data, error } = await supabase.storage
            .from(PAYMENT_BUCKET)
            .createSignedUrl(payment.screenshot_path, 300);

        if (error) {
            console.error("RECEIPT URL ERROR:", error);
        } else {
            receiptContainer.innerHTML = `
                <a href="${escapeHTML(data.signedUrl)}"
                   target="_blank"
                   rel="noopener noreferrer"
                   class="btn btn-sm btn-outline-primary">
                    <i class="bi bi-image"></i> View Payment Screenshot
                </a>
            `;
        }
    }

    getModal("paymentReviewModal")?.show();
};

// ======================================
// UPDATE PAYMENT STATUS
// ======================================

async function savePaymentReview(event) {
    event.preventDefault();

    const button = $("paymentReviewForm")?.querySelector(
        'button[type="submit"]'
    );

    try {
        if (button) button.disabled = true;

        const id = $("reviewPaymentId").value;
        const status = $("paymentReviewStatus").value;
        const remarks = $("paymentReviewRemarks").value.trim();

        const payload = {
            status,
            remarks,
            verified_by: status === "verified" ? adminProfile.id : null,
            verified_at: status === "verified"
                ? new Date().toISOString()
                : null
        };

        const { error } = await supabase
            .from("payments")
            .update(payload)
            .eq("id", id);

        if (error) throw error;

        getModal("paymentReviewModal")?.hide();

        showMessage("Payment status updated successfully.", "success");

        await loadPayments();

    } catch (error) {
        console.error("PAYMENT REVIEW ERROR:", error);
        showMessage(error.message || "Unable to update payment.", "danger");

    } finally {
        if (button) button.disabled = false;
    }
}

// ======================================
// EVENT LISTENERS
// ======================================

function setupEvents() {
    $("paymentForm")?.addEventListener("submit", savePayment);

    $("paymentReviewForm")?.addEventListener(
        "submit",
        savePaymentReview
    );

    $("paymentSearch")?.addEventListener("input", renderPayments);

    $("paymentStatusFilter")?.addEventListener(
        "change",
        renderPayments
    );

    $("refreshPaymentsButton")?.addEventListener(
        "click",
        async () => {
            try {
                await loadInterns();
                await loadPayments();
            } catch (error) {
                showMessage(error.message, "danger");
            }
        }
    );

    $("addPaymentButton")?.addEventListener(
        "click",
        openAddPayment
    );

    $("logoutButton")?.addEventListener("click", async () => {
        await logout();
    });

    $("menuToggle")?.addEventListener("click", () => {
        document.querySelector(".sidebar")?.classList.toggle("open");
    });
}

// ======================================
// INITIALIZE
// ======================================

async function initPayments() {
    try {
        const isAdmin = await verifyAdmin();
        if (!isAdmin) return;

        setupEvents();

        await loadInterns();
        await loadPayments();

    } catch (error) {
        console.error("PAYMENTS INITIALIZATION ERROR:", error);
        showMessage(error.message || "Unable to load payments.", "danger");
    }
}

document.addEventListener("DOMContentLoaded", initPayments);
