
import { supabase } from "./supabase-config.js";

const $ = (id) => document.getElementById(id);

const state = {
    interns: [],
    filteredInterns: [],
    currentPage: 1,
    pageSize: 10,
    selectedInternId: null
};

let internModal;
let viewInternModal;
let deleteInternModal;

// =====================================
// INITIALIZATION
// =====================================

document.addEventListener("DOMContentLoaded", async () => {
    try {
        if ($("internModal")) {
            internModal = new bootstrap.Modal($("internModal"));
        }

        if ($("viewInternModal")) {
            viewInternModal = new bootstrap.Modal($("viewInternModal"));
        }

        if ($("deleteInternModal")) {
            deleteInternModal = new bootstrap.Modal($("deleteInternModal"));
        }

        $("addInternButton")?.addEventListener("click", openAddModal);
        $("saveInternButton")?.addEventListener("click", saveIntern);

        $("internForm")?.addEventListener("submit", (event) => {
            event.preventDefault();
            saveIntern();
        });

        $("internSearch")?.addEventListener("input", applyFilters);
        $("internStatusFilter")?.addEventListener("change", applyFilters);
        $("internCourseFilter")?.addEventListener("change", applyFilters);

        $("refreshInternsButton")?.addEventListener("click", loadInterns);
        $("previousPageButton")?.addEventListener("click", previousPage);
        $("nextPageButton")?.addEventListener("click", nextPage);

        $("confirmDeleteInternButton")?.addEventListener(
            "click",
            deactivateIntern
        );

        // Reset Login ID field after modal closes
        $("internModal")?.addEventListener("hidden.bs.modal", () => {
            const loginInput = $("internLoginId");

            if (loginInput) {
                loginInput.readOnly = false;
                loginInput.disabled = false;
            }
        });

        $("logoutButton")?.addEventListener("click", async () => {
            await supabase.auth.signOut();
            window.location.href = "../login.html";
        });

        $("menuToggle")?.addEventListener("click", () => {
            $("sidebar")?.classList.toggle("active");
        });

        const isAdmin = await verifyAdmin();

        if (isAdmin) {
            await loadInterns();
        }

    } catch (error) {
        console.error("Intern initialization error:", error);
        showMessage(
            error.message || "Unable to initialize Intern Management.",
            "danger"
        );
    }
});

// =====================================
// VERIFY ADMIN
// =====================================

async function verifyAdmin() {
    try {
        const { data: { user }, error: authError } =
            await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
            window.location.href = "../login.html";
            return false;
        }

        const { data: profile, error } = await supabase
            .from("profiles")
            .select("id, full_name, role, is_active")
            .eq("id", user.id)
            .maybeSingle();

        if (error) throw error;

        if (!profile || profile.role !== "admin" || !profile.is_active) {
            showMessage("Admin access required.", "danger");
            return false;
        }

        const name = profile.full_name || "Administrator";

        setText("userName", name);
        setText("userAvatar", name.charAt(0).toUpperCase());
        setText("topbarAvatar", name.charAt(0).toUpperCase());

        return true;

    } catch (error) {
        console.error("ADMIN VERIFICATION ERROR:", error);
        showMessage(error.message, "danger");
        return false;
    }
}

// =====================================
// LOAD INTERNS
// =====================================

async function loadInterns() {
    const tbody = $("internTableBody");

    if (tbody) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-4">
                    Loading interns...
                </td>
            </tr>
        `;
    }

    try {
        const { data: profiles, error } = await supabase
            .from("profiles")
            .select("id, full_name, login_id, role, is_active, created_at")
            .eq("role", "intern")
            .order("created_at", { ascending: false });

        if (error) throw error;

        const ids = (profiles || []).map(item => item.id);
        let details = [];

        if (ids.length) {
            const { data, error: detailError } = await supabase
                .from("intern_details")
                .select("*")
                .in("id", ids);

            if (detailError) throw detailError;

            details = data || [];
        }

        const detailMap = new Map(
            details.map(item => [item.id, item])
        );

        state.interns = (profiles || []).map(profile => {
            const detail = detailMap.get(profile.id) || {};

            return {
                ...profile,
                phone: detail.phone || "",
                address: detail.address || "",
                course: detail.course || "",
                joining_date: detail.joining_date || "",
                duration_months: detail.duration_months || 3
            };
        });

        updateStatistics();
        populateCourseFilter();
        applyFilters();

        showMessage(
            `Intern records loaded: ${state.interns.length}`,
            "success"
        );

    } catch (error) {
        console.error("LOAD INTERNS ERROR:", error);

        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-danger text-center py-4">
                        ${escapeHTML(error.message)}
                    </td>
                </tr>
            `;
        }

        showMessage(error.message, "danger");
    }
}

// =====================================
// STATISTICS
// =====================================

function updateStatistics() {
    const total = state.interns.length;

    const active = state.interns.filter(
        item => item.is_active === true
    ).length;

    setText("totalInterns", total);
    setText("activeInterns", active);
    setText("inactiveInterns", total - active);
}

// =====================================
// COURSE FILTER
// =====================================

function populateCourseFilter() {
    const select = $("internCourseFilter");
    if (!select) return;

    const selected = select.value || "all";

    const courses = [
        ...new Set(
            state.interns.map(item => item.course).filter(Boolean)
        )
    ];

    select.innerHTML = `<option value="all">All Courses</option>`;

    courses.forEach(course => {
        const option = document.createElement("option");
        option.value = course;
        option.textContent = course;
        select.appendChild(option);
    });

    select.value = courses.includes(selected) ? selected : "all";
}

// =====================================
// SEARCH AND FILTER
// =====================================

function applyFilters() {
    const search = ($("internSearch")?.value || "")
        .trim()
        .toLowerCase();

    const status = $("internStatusFilter")?.value || "all";
    const course = $("internCourseFilter")?.value || "all";

    state.filteredInterns = state.interns.filter(intern => {
        const matchesSearch =
            (intern.full_name || "").toLowerCase().includes(search) ||
            (intern.login_id || "").toLowerCase().includes(search) ||
            (intern.phone || "").toLowerCase().includes(search);

        const matchesStatus =
            status === "all" ||
            (status === "active" && intern.is_active) ||
            (status === "inactive" && !intern.is_active);

        const matchesCourse =
            course === "all" || intern.course === course;

        return matchesSearch && matchesStatus && matchesCourse;
    });

    state.currentPage = 1;
    renderInternTable();
}

// =====================================
// RENDER TABLE
// =====================================

function renderInternTable() {
    const tbody = $("internTableBody");
    if (!tbody) return;

    const start = (state.currentPage - 1) * state.pageSize;

    const pageInterns = state.filteredInterns.slice(
        start,
        start + state.pageSize
    );

    if (!pageInterns.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-4">
                    No interns found.
                </td>
            </tr>
        `;
    } else {
        tbody.innerHTML = pageInterns.map(intern => `
            <tr>
                <td><strong>${escapeHTML(intern.full_name)}</strong></td>
                <td>${escapeHTML(intern.login_id || "-")}</td>
                <td>${escapeHTML(intern.phone || "-")}</td>
                <td>${escapeHTML(intern.course || "-")}</td>
                <td>${formatDate(intern.joining_date)}</td>
                <td>
                    <span class="badge ${
                        intern.is_active ? "bg-success" : "bg-secondary"
                    }">
                        ${intern.is_active ? "Active" : "Inactive"}
                    </span>
                </td>
                <td>
                    <button type="button"
                        class="btn btn-sm btn-outline-primary"
                        onclick="viewIntern('${intern.id}')">
                        <i class="bi bi-eye"></i>
                    </button>

                    <button type="button"
                        class="btn btn-sm btn-outline-warning"
                        onclick="editIntern('${intern.id}')">
                        <i class="bi bi-pencil"></i>
                    </button>

                    <button type="button"
                        class="btn btn-sm btn-outline-danger"
                        onclick="confirmDeactivate('${intern.id}')"
                        ${intern.is_active ? "" : "disabled"}>
                        <i class="bi bi-person-dash"></i>
                    </button>
                </td>
            </tr>
        `).join("");
    }

    setText(
        "internRecordCount",
        `Showing ${pageInterns.length} of ${state.filteredInterns.length} interns`
    );

    updatePagination();
}

// =====================================
// PAGINATION
// =====================================

function updatePagination() {
    const pages = Math.ceil(
        state.filteredInterns.length / state.pageSize
    );

    if ($("previousPageButton")) {
        $("previousPageButton").disabled = state.currentPage <= 1;
    }

    if ($("nextPageButton")) {
        $("nextPageButton").disabled =
            pages === 0 || state.currentPage >= pages;
    }
}

function previousPage() {
    if (state.currentPage > 1) {
        state.currentPage--;
        renderInternTable();
    }
}

function nextPage() {
    const pages = Math.ceil(
        state.filteredInterns.length / state.pageSize
    );

    if (state.currentPage < pages) {
        state.currentPage++;
        renderInternTable();
    }
}

// =====================================
// OPEN ADD INTERN MODAL
// =====================================

function openAddModal() {
    const form = $("internForm");

    if (!form || !internModal) return;

    form.reset();

    $("internId").value = "";

    // IMPORTANT: Make Login ID editable every time Add opens
    const loginInput = $("internLoginId");

    loginInput.readOnly = false;
    loginInput.disabled = false;
    loginInput.value = "";
    loginInput.removeAttribute("readonly");
    loginInput.removeAttribute("disabled");

    $("internPassword").readOnly = false;
    $("internPassword").disabled = false;
    $("internPassword").required = true;
    $("internPassword").value = "";

    $("internStatus").value = "true";

    $("internModalTitle").textContent = "Add New Intern";

    $("saveInternButton").innerHTML =
        '<i class="bi bi-check-circle"></i> Save Intern';

    internModal.show();

    setTimeout(() => {
        loginInput.focus();
    }, 300);
}

// =====================================
// EDIT INTERN
// =====================================

window.editIntern = function (id) {
    const intern = state.interns.find(item => item.id === id);

    if (!intern || !internModal) return;

    $("internForm").reset();

    $("internId").value = intern.id;

    $("internModalTitle").textContent = "Edit Intern";

    $("internFullName").value = intern.full_name || "";
    $("internEmail").value = "";
    $("internPhone").value = intern.phone || "";
    $("internAddress").value = intern.address || "";
    $("internCourse").value = intern.course || "";
    $("internJoiningDate").value = intern.joining_date || "";

    $("internDuration").value =
        `${intern.duration_months || 3} Months`;

    $("internStatus").value = String(intern.is_active);

    const loginInput = $("internLoginId");

    loginInput.value = intern.login_id || "";
    loginInput.readOnly = true;
    loginInput.disabled = false;

    $("internPassword").value = "";
    $("internPassword").required = false;

    $("saveInternButton").innerHTML =
        '<i class="bi bi-check-circle"></i> Update Intern';

    internModal.show();
};

// =====================================
// SAVE INTERN
// =====================================

async function saveIntern() {
    const form = $("internForm");

    if (!form || !form.reportValidity()) return;

    const id = $("internId").value;
    const fullName = $("internFullName").value.trim();
    const phone = $("internPhone").value.trim();
    const address = $("internAddress").value.trim();
    const course = $("internCourse").value;
    const joiningDate = $("internJoiningDate").value;

    const durationMonths = parseInt(
        $("internDuration").value,
        10
    );

    const loginId = $("internLoginId").value.trim().toLowerCase();
    const password = $("internPassword").value;
    const isActive = $("internStatus").value === "true";

    if (!fullName || !course || !joiningDate || !loginId) {
        showMessage("Please fill all required fields.", "danger");
        return;
    }

    if (!id && password.length < 8) {
        showMessage(
            "Password must contain at least 8 characters.",
            "danger"
        );
        return;
    }

    const button = $("saveInternButton");

    button.disabled = true;
    button.textContent = id ? "Updating..." : "Saving...";

    try {
        if (id) {
            // UPDATE EXISTING INTERN

            const { data, error } = await supabase
                .from("profiles")
                .update({
                    full_name: fullName,
                    is_active: isActive
                })
                .eq("id", id)
                .eq("role", "intern")
                .select("id")
                .maybeSingle();

            if (error) throw error;

            if (!data) {
                throw new Error("Profile update failed. Check Admin permissions.");
            }

            const detailData = {
                id,
                phone: phone || null,
                address: address || null,
                course,
                joining_date: joiningDate,
                duration_months: durationMonths || 3,
                status: isActive ? "active" : "inactive"
            };

            const { data: existing, error: readError } = await supabase
                .from("intern_details")
                .select("id")
                .eq("id", id)
                .maybeSingle();

            if (readError) throw readError;

            if (existing) {
                const { error: updateError } = await supabase
                    .from("intern_details")
                    .update(detailData)
                    .eq("id", id);

                if (updateError) throw updateError;
            } else {
                const { error: insertError } = await supabase
                    .from("intern_details")
                    .insert(detailData);

                if (insertError) throw insertError;
            }

            showMessage("Intern updated successfully.", "success");

        } else {
            // CREATE NEW INTERN USING EDGE FUNCTION

            const { data, error } = await supabase.functions.invoke(
                "create-intern",
                {
                    body: {
                        full_name: fullName,
                        email: $("internEmail").value.trim(),
                        login_id: loginId,
                        password,
                        phone,
                        address,
                        course,
                        joining_date: joiningDate,
                        duration_months: durationMonths || 3,
                        is_active: isActive
                    }
                }
            );

            if (error) throw error;

            if (data?.error || data?.success === false) {
                throw new Error(data.error || "Unable to create intern.");
            }

            showMessage("Intern created successfully.", "success");
        }

        internModal.hide();
        await loadInterns();

    } catch (error) {
        console.error("SAVE INTERN ERROR:", error);

        showMessage(
            error.message || "Unable to save intern.",
            "danger"
        );

    } finally {
        button.disabled = false;

        button.innerHTML = id
            ? '<i class="bi bi-check-circle"></i> Update Intern'
            : '<i class="bi bi-check-circle"></i> Save Intern';
    }
}

// =====================================
// VIEW INTERN
// =====================================

window.viewIntern = function (id) {
    const intern = state.interns.find(item => item.id === id);

    if (!intern || !viewInternModal) return;

    $("internDetails").innerHTML = `
        <div class="mb-3">
            <strong>Full Name:</strong>
            ${escapeHTML(intern.full_name)}
        </div>

        <div class="mb-3">
            <strong>Login ID:</strong>
            ${escapeHTML(intern.login_id || "-")}
        </div>

        <div class="mb-3">
            <strong>Phone:</strong>
            ${escapeHTML(intern.phone || "-")}
        </div>

        <div class="mb-3">
            <strong>Address:</strong>
            ${escapeHTML(intern.address || "-")}
        </div>

        <div class="mb-3">
            <strong>Course:</strong>
            ${escapeHTML(intern.course || "-")}
        </div>

        <div class="mb-3">
            <strong>Joining Date:</strong>
            ${formatDate(intern.joining_date)}
        </div>

        <div class="mb-3">
            <strong>Duration:</strong>
            ${escapeHTML(intern.duration_months || 3)} Months
        </div>

        <div>
            <strong>Status:</strong>
            ${intern.is_active ? "Active" : "Inactive"}
        </div>
    `;

    viewInternModal.show();
};

// =====================================
// CONFIRM DEACTIVATION
// =====================================

window.confirmDeactivate = function (id) {
    const intern = state.interns.find(item => item.id === id);

    if (!intern || !deleteInternModal) return;

    if (!intern.is_active) {
        showMessage("This intern is already inactive.", "warning");
        return;
    }

    state.selectedInternId = id;

    $("deleteInternMessage").textContent =
        `Are you sure you want to deactivate ${intern.full_name}?`;

    deleteInternModal.show();
};

// =====================================
// DEACTIVATE INTERN
// =====================================

async function deactivateIntern() {
    const id = state.selectedInternId;

    if (!id) {
        showMessage("Please select an intern first.", "warning");
        return;
    }

    const button = $("confirmDeleteInternButton");

    button.disabled = true;
    button.textContent = "Updating...";

    try {
        const { data, error } = await supabase
            .from("profiles")
            .update({ is_active: false })
            .eq("id", id)
            .eq("role", "intern")
            .select("id")
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            throw new Error("Unable to deactivate intern.");
        }

        deleteInternModal?.hide();

        showMessage("Intern deactivated successfully.", "success");

        await loadInterns();

    } catch (error) {
        console.error("DEACTIVATE ERROR:", error);
        showMessage(error.message, "danger");

    } finally {
        button.disabled = false;
        button.textContent = "Confirm";
        state.selectedInternId = null;
    }
}

// =====================================
// HELPERS
// =====================================

function setText(id, value) {
    const element = $(id);

    if (element) {
        element.textContent = value ?? "";
    }
}

function formatDate(date) {
    if (!date) return "-";

    const parsed = new Date(`${date}T00:00:00`);

    if (Number.isNaN(parsed.getTime())) return "-";

    return parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function showMessage(message, type = "success") {
    const element = $("internMessage");

    if (!element) return;

    element.className = `alert alert-${type} mt-3`;
    element.textContent = message;

    if (type === "success" || type === "warning") {
        setTimeout(() => {
            element.textContent = "";
            element.className = "mt-3";
        }, 4000);
    }
}
