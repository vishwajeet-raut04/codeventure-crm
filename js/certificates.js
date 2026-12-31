
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM - ADMIN CERTIFICATES
// ==========================================

const $ = (id) => document.getElementById(id);

const BUCKET_NAME = "certificates";
const MAX_FILE_SIZE = 10 * 1024 * 1024;

let currentAdmin = null;
let allInterns = [];
let allCertificates = [];

// ==========================================
// HELPERS
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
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

function showMessage(message, type = "success") {
    const element = $("certificateMessage");
    if (!element) return;

    element.innerHTML = `
        <div class="alert alert-${type} alert-dismissible fade show">
            ${escapeHTML(message)}
            <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
        </div>
    `;
}

function showTableMessage(message) {
    const element = $("certificatesTableBody");

    if (element) {
        element.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-4">
                    ${escapeHTML(message)}
                </td>
            </tr>
        `;
    }
}

function setButtonLoading(loading) {
    const button = $("uploadCertificateButton");
    if (!button) return;

    button.disabled = loading;

    button.innerHTML = loading
        ? `<span class="spinner-border spinner-border-sm me-2"></span>Uploading...`
        : `<i class="bi bi-cloud-upload me-2"></i>Upload Certificate`;
}

// ==========================================
// INITIALIZATION
// ==========================================

document.addEventListener("DOMContentLoaded", async () => {

    $("certificateForm")?.addEventListener("submit", uploadCertificate);

    $("refreshCertificatesButton")?.addEventListener("click", loadCertificates);

    $("certificateSearch")?.addEventListener("input", renderCertificates);

    $("certificateStatusFilter")?.addEventListener("change", renderCertificates);

    $("logoutButton")?.addEventListener("click", logout);

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("open");
    });

    $("certificatesTableBody")?.addEventListener("click", handleTableAction);

    $("resetCertificateButton")?.addEventListener("click", () => {
        $("certificateId").value = "";
        $("certificateMessage").innerHTML = "";
    });

    await initializePage();
});

async function initializePage() {

    try {
        currentAdmin = await getCurrentProfile();

        if (!currentAdmin || currentAdmin.role !== "admin" || !currentAdmin.is_active) {
            window.location.href = "../login.html";
            return;
        }

        const adminName = currentAdmin.full_name || "Admin";
        const initials = adminName
            .split(" ")
            .map(word => word[0])
            .join("")
            .substring(0, 2)
            .toUpperCase();

        if ($("adminName")) $("adminName").textContent = adminName;
        if ($("adminAvatar")) $("adminAvatar").textContent = initials;
        if ($("topbarAvatar")) $("topbarAvatar").textContent = initials;

        await loadInterns();
        await loadCertificates();

    } catch (error) {
        console.error("CERTIFICATE INITIALIZATION ERROR:", error);
        showMessage("Unable to initialize certificate page.", "danger");
    }
}

// ==========================================
// LOAD ACTIVE INTERNS
// ==========================================

async function loadInterns() {

    const select = $("certificateIntern");

    if (!select) return;

    select.innerHTML = `<option value="">Loading interns...</option>`;

    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id")
        .eq("role", "intern")
        .eq("is_active", true)
        .order("full_name");

    if (error) {
        console.error("LOAD INTERNS ERROR:", error);
        select.innerHTML = `<option value="">Unable to load interns</option>`;
        return;
    }

    allInterns = data || [];

    if (allInterns.length === 0) {
        select.innerHTML = `<option value="">No active interns found</option>`;
        return;
    }

    select.innerHTML = `
        <option value="">Select Intern</option>
        ${allInterns.map(intern => `
            <option value="${escapeHTML(intern.id)}">
                ${escapeHTML(intern.full_name)}
                (${escapeHTML(intern.login_id || "No Login ID")})
            </option>
        `).join("")}
    `;
}

// ==========================================
// UPLOAD CERTIFICATE
// ==========================================

async function uploadCertificate(event) {

    event.preventDefault();

    if (!currentAdmin || currentAdmin.role !== "admin") {
        showMessage("Unauthorized action.", "danger");
        return;
    }

    const internId = $("certificateIntern").value.trim();
    const certificateNumber = $("certificateNumber").value.trim();
    const program = $("certificateProgram").value.trim();
    const issueDate = $("certificateIssueDate").value;
    const file = $("certificateFile").files[0];
    const remarks = $("certificateRemarks").value.trim();

    // Validation
    if (!internId || !certificateNumber || !program || !issueDate || !file) {
        showMessage("Please complete all required fields and select a PDF.", "warning");
        return;
    }

    if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) {
        showMessage("Only PDF files are allowed.", "warning");
        return;
    }

    if (file.size > MAX_FILE_SIZE) {
        showMessage("PDF size must not exceed 10 MB.", "warning");
        return;
    }

    const selectedIntern = allInterns.find(intern => intern.id === internId);

    if (!selectedIntern) {
        showMessage("Please select a valid active intern.", "warning");
        return;
    }

    // Check duplicate certificate number
    const duplicate = allCertificates.some(certificate =>
        certificate.certificate_number.toLowerCase() === certificateNumber.toLowerCase()
    );

    if (duplicate) {
        showMessage("This certificate number already exists.", "warning");
        return;
    }

    setButtonLoading(true);

    let uploadedPath = null;

    try {

        const cleanNumber = certificateNumber
            .replace(/[^a-zA-Z0-9_-]/g, "_");

        const filePath = `${internId}/${Date.now()}_${cleanNumber}.pdf`;

        // Upload PDF to private Storage bucket
        const { error: uploadError } = await supabase.storage
            .from(BUCKET_NAME)
            .upload(filePath, file, {
                contentType: "application/pdf",
                upsert: false
            });

        if (uploadError) throw uploadError;

        uploadedPath = filePath;

        // Save certificate record
        const { error: insertError } = await supabase
            .from("certificates")
            .insert({
                intern_id: internId,
                certificate_number: certificateNumber,
                program: program,
                issue_date: issueDate,
                file_path: uploadedPath,
                status: "issued",
                remarks: remarks || null,
                issued_by: currentAdmin.id
            });

        if (insertError) throw insertError;

        showMessage("Certificate uploaded and saved successfully.", "success");

        $("certificateForm").reset();

        await loadCertificates();

    } catch (error) {

        console.error("UPLOAD CERTIFICATE ERROR:", error);

        // Remove uploaded file if database insert fails
        if (uploadedPath) {
            const { error: removeError } = await supabase.storage
                .from(BUCKET_NAME)
                .remove([uploadedPath]);

            if (removeError) {
                console.error("STORAGE CLEANUP ERROR:", removeError);
            }
        }

        showMessage(
            error.message || "Unable to upload certificate.",
            "danger"
        );

    } finally {
        setButtonLoading(false);
    }
}

// ==========================================
// LOAD CERTIFICATES
// ==========================================

async function loadCertificates() {

    showTableMessage("Loading certificates...");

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
                remarks,
                issued_by
            `)
            .order("issue_date", { ascending: false });

        if (error) throw error;

        allCertificates = data || [];

        // Fetch intern names separately
        const internIds = [...new Set(
            allCertificates.map(item => item.intern_id).filter(Boolean)
        )];

        let profiles = [];

        if (internIds.length > 0) {

            const { data: profileData, error: profileError } = await supabase
                .from("profiles")
                .select("id, full_name, login_id")
                .in("id", internIds);

            if (profileError) throw profileError;

            profiles = profileData || [];
        }

        const profileMap = new Map(
            profiles.map(profile => [profile.id, profile])
        );

        allCertificates = allCertificates.map(certificate => ({
            ...certificate,
            intern: profileMap.get(certificate.intern_id) || null
        }));

        updateStatistics();
        renderCertificates();

    } catch (error) {

        console.error("LOAD CERTIFICATES ERROR:", error);

        showTableMessage("Unable to load certificates. Please check permissions.");

    }
}

// ==========================================
// UPDATE STATISTICS
// ==========================================

function updateStatistics() {

    const total = allCertificates.length;

    const issued = allCertificates.filter(
        item => item.status === "issued"
    ).length;

    const activeInternIds = allInterns.map(intern => intern.id);

    const issuedInternIds = new Set(
        allCertificates
            .filter(item => item.status === "issued")
            .map(item => item.intern_id)
    );

    const withoutCertificate = activeInternIds.filter(
        id => !issuedInternIds.has(id)
    ).length;

    if ($("totalCertificates")) {
        $("totalCertificates").textContent = total;
    }

    if ($("issuedCertificates")) {
        $("issuedCertificates").textContent = issued;
    }

    if ($("pendingCertificates")) {
        $("pendingCertificates").textContent = withoutCertificate;
    }
}

// ==========================================
// RENDER CERTIFICATES
// ==========================================

function renderCertificates() {

    const tbody = $("certificatesTableBody");

    if (!tbody) return;

    const search = ($("certificateSearch")?.value || "")
        .trim()
        .toLowerCase();

    const status = $("certificateStatusFilter")?.value || "";

    const filtered = allCertificates.filter(certificate => {

        const internName = certificate.intern?.full_name || "";
        const loginId = certificate.intern?.login_id || "";

        const matchesSearch =
            internName.toLowerCase().includes(search) ||
            loginId.toLowerCase().includes(search) ||
            certificate.certificate_number.toLowerCase().includes(search) ||
            certificate.program.toLowerCase().includes(search);

        const matchesStatus = !status || certificate.status === status;

        return matchesSearch && matchesStatus;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-4 text-muted">
                    No certificate records found.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map((certificate, index) => {

        const internName = certificate.intern?.full_name || "Unknown Intern";

        const badge = certificate.status === "issued"
            ? `<span class="badge bg-success">Issued</span>`
            : `<span class="badge bg-danger">Revoked</span>`;

        return `
            <tr>
                <td>${index + 1}</td>

                <td>
                    <strong>${escapeHTML(internName)}</strong>
                    <br>
                    <small class="text-muted">
                        ${escapeHTML(certificate.intern?.login_id || "")}
                    </small>
                </td>

                <td>${escapeHTML(certificate.certificate_number)}</td>

                <td>${escapeHTML(certificate.program)}</td>

                <td>${formatDate(certificate.issue_date)}</td>

                <td>${badge}</td>

                <td>
                    <button
                        class="btn btn-sm btn-outline-primary"
                        data-action="view"
                        data-id="${escapeHTML(certificate.id)}">
                        <i class="bi bi-file-earmark-pdf"></i>
                        View PDF
                    </button>
                </td>

                <td>
                    ${
                        certificate.status === "issued"
                        ? `
                            <button
                                class="btn btn-sm btn-outline-danger"
                                data-action="revoke"
                                data-id="${escapeHTML(certificate.id)}">
                                Revoke
                            </button>
                        `
                        : `
                            <span class="text-muted small">Revoked</span>
                        `
                    }
                </td>
            </tr>
        `;

    }).join("");
}

// ==========================================
// TABLE ACTIONS
// ==========================================

async function handleTableAction(event) {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const action = button.dataset.action;
    const certificateId = button.dataset.id;

    const certificate = allCertificates.find(
        item => item.id === certificateId
    );

    if (!certificate) return;

    if (action === "view") {
        await viewCertificate(certificate);
    }

    if (action === "revoke") {
        await revokeCertificate(certificate);
    }
}

// ==========================================
// VIEW / DOWNLOAD PDF
// ==========================================

async function viewCertificate(certificate) {

    try {

        if (!certificate.file_path) {
            showMessage("Certificate PDF path not found.", "danger");
            return;
        }

        const { data, error } = await supabase.storage
            .from(BUCKET_NAME)
            .createSignedUrl(certificate.file_path, 300);

        if (error) throw error;

        if (!data?.signedUrl) {
            throw new Error("Unable to generate certificate link.");
        }

        window.open(data.signedUrl, "_blank", "noopener,noreferrer");

    } catch (error) {

        console.error("VIEW CERTIFICATE ERROR:", error);

        showMessage(error.message || "Unable to open certificate PDF.", "danger");
    }
}

// ==========================================
// REVOKE CERTIFICATE
// ==========================================

async function revokeCertificate(certificate) {

    const confirmed = window.confirm(
        `Are you sure you want to revoke certificate ${certificate.certificate_number}?`
    );

    if (!confirmed) return;

    try {

        const { error } = await supabase
            .from("certificates")
            .update({
                status: "revoked"
            })
            .eq("id", certificate.id);

        if (error) throw error;

        showMessage("Certificate revoked successfully.", "success");

        await loadCertificates();

    } catch (error) {

        console.error("REVOKE CERTIFICATE ERROR:", error);

        showMessage(error.message || "Unable to revoke certificate.", "danger");
    }
}
