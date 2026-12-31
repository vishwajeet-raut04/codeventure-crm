
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE - INTERN CERTIFICATES
// ==========================================

const BUCKET_NAME = "certificates";

const $ = (id) => document.getElementById(id);

let currentIntern = null;
let allCertificates = [];

// ==========================================
// HELPERS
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

function formatDate(date) {
    if (!date) return "-";

    const d = new Date(`${date}T00:00:00`);

    return d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function showMessage(message, type = "danger") {
    const element = $("certificateMessage");

    if (!element) return;

    element.innerHTML = `
        <div class="alert alert-${type} alert-dismissible fade show">
            ${escapeHTML(message)}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        </div>
    `;
}

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", async () => {

    $("refreshCertificatesButton")?.addEventListener(
        "click",
        loadCertificates
    );

    $("logoutButton")?.addEventListener("click", logout);

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    $("certificateList")?.addEventListener("click", handleCertificateAction);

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
            window.location.href = "../login.html";
            return;
        }

        const name = currentIntern.full_name || "Intern";

        const initials = name
            .split(" ")
            .map(word => word[0])
            .join("")
            .substring(0, 2)
            .toUpperCase();

        if ($("internName")) {
            $("internName").textContent = name;
        }

        if ($("internAvatar")) {
            $("internAvatar").textContent = initials;
        }

        if ($("topbarAvatar")) {
            $("topbarAvatar").textContent = initials;
        }

        await loadCertificates();

    } catch (error) {

        console.error("INTERN CERTIFICATE INIT ERROR:", error);

        showMessage("Unable to load your certificate page.");

    }
}

// ==========================================
// LOAD OWN CERTIFICATES ONLY
// ==========================================

async function loadCertificates() {

    const loading = $("certificateLoading");
    const empty = $("noCertificateMessage");
    const list = $("certificateList");

    if (loading) loading.hidden = false;
    if (empty) empty.hidden = true;
    if (list) list.hidden = true;

    try {

        const { data, error } = await supabase
            .from("certificates")
            .select(`
                id,
                intern_id,
                certificate_number,
                program,
                issue_date,
                file_path,
                status,
                remarks
            `)
            .eq("intern_id", currentIntern.id)
            .order("issue_date", { ascending: false });

        if (error) throw error;

        allCertificates = data || [];

        renderCertificates();

    } catch (error) {

        console.error("LOAD INTERN CERTIFICATES ERROR:", error);

        showMessage(
            error.message || "Unable to load certificates.",
            "danger"
        );

        if (empty) {
            empty.hidden = false;
            empty.innerHTML = `
                <i class="bi bi-exclamation-circle text-danger"
                   style="font-size:45px;"></i>
                <h5 class="mt-3">Unable to load certificates</h5>
                <p class="text-muted">
                    Please refresh the page or contact Admin.
                </p>
            `;
        }

    } finally {

        if (loading) loading.hidden = true;

    }
}

// ==========================================
// RENDER CERTIFICATES
// ==========================================

function renderCertificates() {

    const list = $("certificateList");
    const empty = $("noCertificateMessage");

    if (!list || !empty) return;

    // Only issued certificates are available
    const issuedCertificates = allCertificates.filter(
        certificate => certificate.status === "issued"
    );

    const revokedCertificates = allCertificates.filter(
        certificate => certificate.status === "revoked"
    );

    // Status badge
    const badge = $("certificateStatusBadge");
    const description = $("certificateStatusDescription");

    if (issuedCertificates.length > 0) {

        if (badge) {
            badge.className = "badge bg-success px-3 py-2";
            badge.textContent = "Available";
        }

        if (description) {
            description.textContent =
                "Your certificate has been uploaded by CodeVenture Admin.";
        }

    } else if (revokedCertificates.length > 0) {

        if (badge) {
            badge.className = "badge bg-danger px-3 py-2";
            badge.textContent = "Revoked";
        }

        if (description) {
            description.textContent =
                "Your certificate is currently revoked. Contact Admin for details.";
        }

    } else {

        if (badge) {
            badge.className = "badge bg-warning text-dark px-3 py-2";
            badge.textContent = "In Progress";
        }

        if (description) {
            description.textContent =
                "Your certificate is currently in progress.";
        }

    }

    if (issuedCertificates.length === 0) {

        list.hidden = true;
        empty.hidden = false;

        empty.innerHTML = `
            <i class="bi bi-file-earmark-lock text-muted"
               style="font-size:55px;"></i>

            <h5 class="mt-3">
                ${revokedCertificates.length > 0
                    ? "Certificate Revoked"
                    : "Certificate In Progress"}
            </h5>

            <p class="text-muted">
                ${revokedCertificates.length > 0
                    ? "Please contact CodeVenture Admin for more information."
                    : "Your certificate has not been uploaded yet. Please check again later."}
            </p>
        `;

        return;
    }

    empty.hidden = true;
    list.hidden = false;

    list.innerHTML = issuedCertificates.map(certificate => `

        <div class="col-12 col-lg-6">

            <div class="border rounded-3 p-4 h-100">

                <div class="d-flex justify-content-between align-items-start mb-3">

                    <div class="d-flex align-items-center gap-3">

                        <div class="rounded bg-light p-3">
                            <i class="bi bi-file-earmark-pdf text-danger"
                               style="font-size:28px;"></i>
                        </div>

                        <div>
                            <h6 class="mb-1">
                                ${escapeHTML(certificate.program)}
                            </h6>

                            <span class="badge bg-success">
                                Available
                            </span>
                        </div>

                    </div>

                </div>

                <hr>

                <div class="mb-2">
                    <small class="text-muted">Certificate Number</small>
                    <div class="fw-semibold">
                        ${escapeHTML(certificate.certificate_number)}
                    </div>
                </div>

                <div class="mb-3">
                    <small class="text-muted">Issue Date</small>
                    <div class="fw-semibold">
                        ${formatDate(certificate.issue_date)}
                    </div>
                </div>

                ${
                    certificate.remarks
                    ? `
                        <div class="mb-3">
                            <small class="text-muted">Remarks</small>
                            <div>${escapeHTML(certificate.remarks)}</div>
                        </div>
                    `
                    : ""
                }

                <div class="d-flex gap-2 flex-wrap">

                    <button
                        class="btn btn-outline-primary btn-sm"
                        data-action="view"
                        data-id="${escapeHTML(certificate.id)}">

                        <i class="bi bi-eye me-1"></i>
                        View PDF

                    </button>

                    <button
                        class="btn btn-primary btn-sm"
                        data-action="download"
                        data-id="${escapeHTML(certificate.id)}">

                        <i class="bi bi-download me-1"></i>
                        Download

                    </button>

                </div>

            </div>

        </div>

    `).join("");
}

// ==========================================
// CERTIFICATE ACTIONS
// ==========================================

async function handleCertificateAction(event) {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const certificateId = button.dataset.id;

    const certificate = allCertificates.find(
        item => item.id === certificateId
    );

    if (!certificate) return;

    if (
        certificate.intern_id !== currentIntern.id ||
        certificate.status !== "issued"
    ) {
        showMessage("You are not authorized to access this certificate.");
        return;
    }

    if (action === "view") {
        await viewCertificate(certificate);
    }

    if (action === "download") {
        await downloadCertificate(certificate);
    }
}

// ==========================================
// CREATE SIGNED URL
// ==========================================

async function getCertificateUrl(certificate) {

    const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrl(certificate.file_path, 300);

    if (error) throw error;

    if (!data?.signedUrl) {
        throw new Error("Unable to generate certificate link.");
    }

    return data.signedUrl;
}

// ==========================================
// VIEW PDF
// ==========================================

async function viewCertificate(certificate) {

    try {

        if (!certificate.file_path) {
            throw new Error("Certificate PDF not found.");
        }

        const url = await getCertificateUrl(certificate);

        window.open(url, "_blank", "noopener,noreferrer");

    } catch (error) {

        console.error("VIEW CERTIFICATE ERROR:", error);

        showMessage(error.message || "Unable to open certificate.");

    }
}

// ==========================================
// DOWNLOAD PDF
// ==========================================

async function downloadCertificate(certificate) {

    try {

        if (!certificate.file_path) {
            throw new Error("Certificate PDF not found.");
        }

        const url = await getCertificateUrl(certificate);

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Unable to download certificate PDF.");
        }

        const blob = await response.blob();

        const objectUrl = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = objectUrl;

        link.download =
            `${certificate.certificate_number || "Certificate"}.pdf`;

        document.body.appendChild(link);

        link.click();

        link.remove();

        URL.revokeObjectURL(objectUrl);

    } catch (error) {

        console.error("DOWNLOAD CERTIFICATE ERROR:", error);

        showMessage(error.message || "Unable to download certificate.");

    }
}
 