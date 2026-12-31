
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM - INTERN PAYMENTS
// ==========================================

const $ = (id) => document.getElementById(id);

const DEFAULT_INTERNSHIP_FEE = 5500;

let currentIntern = null;
let allPayments = [];

// ==========================================
// PAGE INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", async () => {

    $("refreshPaymentsButton")?.addEventListener("click", loadPayments);

    $("logoutButton")?.addEventListener("click", logout);

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    await initializePage();
});

async function initializePage() {

    try {

        currentIntern = await getCurrentProfile();

        if (!currentIntern) {
            window.location.replace("../login.html");
            return;
        }

        if (
            currentIntern.role !== "intern" ||
            !currentIntern.is_active
        ) {
            window.location.replace("../login.html");
            return;
        }

        const name = currentIntern.full_name || "Intern";

        if ($("internName")) {
            $("internName").textContent = name;
        }

        const initials = name
            .split(" ")
            .filter(Boolean)
            .map(word => word.charAt(0))
            .join("")
            .substring(0, 2)
            .toUpperCase();

        if ($("internAvatar")) {
            $("internAvatar").textContent = initials;
        }

        if ($("topbarAvatar")) {
            $("topbarAvatar").textContent = initials;
        }

        await loadPayments();

    } catch (error) {

        console.error("PAYMENT INITIALIZATION ERROR:", error);

        showMessage(
            error.message || "Unable to initialize payment page.",
            "danger"
        );

    }
}

// ==========================================
// LOAD PAYMENT RECORDS
// ==========================================

async function loadPayments() {

    const tbody = $("paymentsTableBody");
    const refreshButton = $("refreshPaymentsButton");

    if (!currentIntern) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="6" class="text-center py-4">
                Loading payment records...
            </td>
        </tr>
    `;

    if (refreshButton) {
        refreshButton.disabled = true;
    }

    try {

        const { data, error } = await supabase
            .from("payments")
            .select(`
                id,
                intern_id,
                fee_type,
                amount,
                payment_date,
                transaction_reference,
                remarks,
                status
            `)
            .eq("intern_id", currentIntern.id)
            .order("payment_date", {
                ascending: false
            });

        if (error) throw error;

        allPayments = data || [];

        updatePaymentStatistics();

        renderPayments();

    } catch (error) {

        console.error("LOAD PAYMENTS ERROR:", error);

        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-danger py-4">
                    Unable to load payment records.
                </td>
            </tr>
        `;

        showMessage(
            error.message || "Failed to load payments.",
            "danger"
        );

    } finally {

        if (refreshButton) {
            refreshButton.disabled = false;
        }

    }
}

// ==========================================
// PAYMENT STATISTICS
// ==========================================

function updatePaymentStatistics() {

    // Fixed internship fee
    const totalFees = DEFAULT_INTERNSHIP_FEE;

    // Only verified payments count as paid
    const paidAmount = allPayments
        .filter(payment => payment.status === "verified")
        .reduce(
            (sum, payment) => sum + Number(payment.amount || 0),
            0
        );

    // Remaining fee
    const pendingAmount = Math.max(
        0,
        totalFees - paidAmount
    );

    $("totalFees").textContent = formatCurrency(totalFees);

    $("paidAmount").textContent = formatCurrency(paidAmount);

    $("pendingAmount").textContent = formatCurrency(pendingAmount);
}

// ==========================================
// RENDER PAYMENT HISTORY
// ==========================================

function renderPayments() {

    const tbody = $("paymentsTableBody");

    if (!allPayments.length) {

        tbody.innerHTML = `
            <tr>
                <td colspan="6" class="text-center py-5">

                    <i class="bi bi-wallet2 fs-1 text-secondary d-block mb-3"></i>

                    <h6>No Payment Records Found</h6>

                    <p class="text-secondary mb-0">
                        Your payment records will appear here.
                    </p>

                </td>
            </tr>
        `;

        return;
    }

    tbody.innerHTML = allPayments.map((payment, index) => {

        return `
            <tr>

                <td>${index + 1}</td>

                <td>
                    ${escapeHTML(formatFeeType(payment.fee_type))}
                </td>

                <td>
                    <span class="payment-amount">
                        ${formatCurrency(payment.amount)}
                    </span>
                </td>

                <td>
                    ${formatDate(payment.payment_date)}
                </td>

                <td>
                    ${escapeHTML(payment.transaction_reference || "-")}
                </td>

                <td>
                    ${escapeHTML(payment.remarks || "-")}
                </td>

            </tr>
        `;

    }).join("");

}

// ==========================================
// FORMAT FEE TYPE
// ==========================================

function formatFeeType(type) {

    const types = {
        internship_fee: "Internship Fee",
        registration_fee: "Registration Fee",
        other: "Other"
    };

    return types[type] || type || "Payment";
}

// ==========================================
// FORMAT CURRENCY
// ==========================================

function formatCurrency(amount) {

    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2
    }).format(Number(amount || 0));

}

// ==========================================
// FORMAT DATE
// ==========================================

function formatDate(date) {

    if (!date) return "-";

    const parsedDate = new Date(date + "T00:00:00");

    if (Number.isNaN(parsedDate.getTime())) {
        return "-";
    }

    return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }).format(parsedDate);

}

// ==========================================
// SAFE HTML
// ==========================================

function escapeHTML(value) {

    const element = document.createElement("span");

    element.textContent = value ?? "";

    return element.innerHTML;

}

// ==========================================
// MESSAGE
// ==========================================

function showMessage(message, type = "info") {

    const messageBox = $("paymentMessage");

    if (!messageBox) return;

    messageBox.innerHTML = `
        <div class="alert alert-${type} alert-dismissible fade show">

            ${escapeHTML(message)}

            <button
                type="button"
                class="btn-close"
                data-bs-dismiss="alert">
            </button>

        </div>
    `;

}
