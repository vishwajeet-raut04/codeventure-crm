
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// ==========================================
// CODEVENTURE CRM - ADMIN NOTIFICATIONS
// ==========================================

const $ = (id) => document.getElementById(id);

let currentAdmin = null;
let activeInterns = [];
let allNotifications = [];

const notificationModalElement = $("notificationModal");
const notificationModal = notificationModalElement
    ? bootstrap.Modal.getOrCreateInstance(notificationModalElement)
    : null;

// ==========================================
// HELPERS
// ==========================================

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatDate(value) {
    if (!value) return "-";

    const date = new Date(value);

    if (isNaN(date.getTime())) return "-";

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function showMessage(message, type = "info") {
    const element = $("notificationMessage");

    if (!element) return;

    element.className = `small mt-2 mb-0 text-${type}`;
    element.textContent = message;
}

function setButtonLoading(button, loading, text = "Send Notification") {
    if (!button) return;

    button.disabled = loading;

    button.innerHTML = loading
        ? `<span class="spinner-border spinner-border-sm me-2"></span>Sending...`
        : `<i class="bi bi-send me-1"></i>${text}`;
}

// ==========================================
// AUTHENTICATION
// ==========================================

async function initializePage() {
    try {
        currentAdmin = await getCurrentProfile();

        if (
            !currentAdmin ||
            currentAdmin.role !== "admin" ||
            !currentAdmin.is_active
        ) {
            window.location.href = "../login.html";
            return;
        }

        await loadInterns();
        await loadNotifications();

        setupEventListeners();

    } catch (error) {
        console.error("NOTIFICATION INITIALIZATION ERROR:", error);
        showMessage("Unable to initialize notifications page.", "danger");
    }
}

// ==========================================
// LOAD ACTIVE INTERNS
// ==========================================

async function loadInterns() {
    const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, login_id")
        .eq("role", "intern")
        .eq("is_active", true)
        .order("full_name", { ascending: true });

    if (error) {
        console.error("LOAD INTERNS ERROR:", error);
        throw error;
    }

    activeInterns = data || [];

    const select = $("notificationInterns");

    if (!select) return;

    if (activeInterns.length === 0) {
        select.innerHTML = `
            <option value="">No active interns found</option>
        `;
        return;
    }

    select.innerHTML = activeInterns.map(intern => `
        <option value="${escapeHTML(intern.id)}">
            ${escapeHTML(intern.full_name)} (${escapeHTML(intern.login_id)})
        </option>
    `).join("");
}

// ==========================================
// LOAD NOTIFICATIONS
// ==========================================

async function loadNotifications() {
    const list = $("notificationList");

    if (list) {
        list.innerHTML = `
            <p class="text-center text-muted py-4">
                <span class="spinner-border spinner-border-sm me-2"></span>
                Loading notifications...
            </p>
        `;
    }

    const { data, error } = await supabase
        .from("notifications")
        .select(`
            id,
            recipient_id,
            title,
            message,
            notification_type,
            is_read,
            created_by,
            created_at
        `)
        .eq("created_by", currentAdmin.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("LOAD NOTIFICATIONS ERROR:", error);

        if (list) {
            list.innerHTML = `
                <p class="text-center text-danger py-4">
                    Unable to load notifications.
                </p>
            `;
        }

        showMessage(error.message, "danger");
        return;
    }

    allNotifications = data || [];

    await renderNotifications();
    updateStatistics();
}

// ==========================================
// RENDER NOTIFICATION HISTORY
// ==========================================

async function renderNotifications() {
    const list = $("notificationList");

    if (!list) return;

    const search = ($("notificationSearch")?.value || "")
        .toLowerCase().trim();

    const type = $("notificationTypeFilter")?.value || "";

    const filtered = allNotifications.filter(item => {
        const matchesSearch =
            (item.title || "").toLowerCase().includes(search) ||
            (item.message || "").toLowerCase().includes(search);

        const matchesType =
            !type || item.notification_type === type;

        return matchesSearch && matchesType;
    });

    if (filtered.length === 0) {
        list.innerHTML = `
            <div class="text-center text-muted py-5">
                <i class="bi bi-bell-slash fs-1"></i>
                <p class="mt-2 mb-0">No notifications found.</p>
            </div>
        `;
        return;
    }

    const recipientIds = [...new Set(
        filtered.map(item => item.recipient_id).filter(Boolean)
    )];

    const internMap = {};

    if (recipientIds.length > 0) {
        const { data: interns, error } = await supabase
            .from("profiles")
            .select("id, full_name, login_id")
            .in("id", recipientIds);

        if (error) {
            console.error("LOAD RECIPIENT NAMES ERROR:", error);
        } else {
            (interns || []).forEach(intern => {
                internMap[intern.id] = intern;
            });
        }
    }

    const typeLabels = {
        announcement: "Announcement",
        task: "Task Update",
        payment: "Payment Update",
        general: "General"
    };

    const typeIcons = {
        announcement: "bi-megaphone",
        task: "bi-list-task",
        payment: "bi-credit-card",
        general: "bi-info-circle"
    };

    list.innerHTML = filtered.map(item => {
        const recipient = item.recipient_id
            ? internMap[item.recipient_id]
            : null;

        const recipientName = item.recipient_id
            ? (recipient
                ? escapeHTML(recipient.full_name)
                : "Intern")
            : "Legacy Global Notification";

        const typeLabel =
            typeLabels[item.notification_type] || "General";

        const typeIcon =
            typeIcons[item.notification_type] || "bi-bell";

        return `
            <div class="border rounded-3 p-3 mb-3 notification-item">

                <div class="d-flex justify-content-between
                            align-items-start flex-wrap gap-2">

                    <div class="d-flex gap-3 flex-grow-1">

                        <div class="rounded-circle bg-primary-subtle
                                    text-primary d-flex align-items-center
                                    justify-content-center"
                             style="width:45px;height:45px;min-width:45px;">

                            <i class="bi ${typeIcon} fs-5"></i>

                        </div>

                        <div class="flex-grow-1">

                            <div class="d-flex align-items-center
                                        flex-wrap gap-2">

                                <h6 class="fw-bold mb-1">
                                    ${escapeHTML(item.title)}
                                </h6>

                                <span class="badge bg-primary-subtle text-primary">
                                    ${escapeHTML(typeLabel)}
                                </span>

                                ${item.is_read
                                    ? `<span class="badge bg-success-subtle text-success">Read</span>`
                                    : `<span class="badge bg-warning-subtle text-warning">Unread</span>`
                                }

                            </div>

                            <p class="text-muted mb-2"
                               style="white-space:pre-wrap;overflow-wrap:anywhere;">
                                ${escapeHTML(item.message)}
                            </p>

                            <small class="text-muted">
                                <i class="bi bi-person me-1"></i>
                                ${recipientName}

                                <span class="mx-2">•</span>

                                <i class="bi bi-clock me-1"></i>
                                ${formatDate(item.created_at)}
                            </small>

                        </div>
                    </div>

                    <button
                        class="btn btn-outline-danger btn-sm delete-notification"
                        data-id="${escapeHTML(item.id)}"
                        title="Delete Notification">

                        <i class="bi bi-trash"></i>

                    </button>

                </div>
            </div>
        `;
    }).join("");
}

// ==========================================
// STATISTICS
// ==========================================

function updateStatistics() {
    const total = allNotifications.length;

    const uniqueRecipients = new Set(
        allNotifications
            .map(item => item.recipient_id)
            .filter(Boolean)
    );

    const unread = allNotifications.filter(
        item => item.is_read === false
    ).length;

    if ($("totalNotifications")) {
        $("totalNotifications").textContent = total;
    }

    if ($("notificationRecipients")) {
        $("notificationRecipients").textContent =
            uniqueRecipients.size;
    }

    if ($("unreadNotifications")) {
        $("unreadNotifications").textContent = unread;
    }
}

// ==========================================
// SEND NOTIFICATION
// ==========================================

async function handleNotificationSubmit(event) {
    event.preventDefault();

    const button = $("sendNotificationButton");

    const title = $("notificationTitle").value.trim();
    const message = $("notificationBody").value.trim();
    const type = $("notificationType").value;
    const audience = $("notificationAudience").value;

    if (!title || !message) {
        showMessage("Please enter title and message.", "danger");
        return;
    }

    let recipients = [];

    // SELECTED INTERNS
    if (audience === "selected") {
        recipients = Array.from(
            $("notificationInterns").selectedOptions
        )
            .map(option => option.value)
            .filter(Boolean);

        if (recipients.length === 0) {
            showMessage(
                "Please select at least one intern.",
                "danger"
            );
            return;
        }

    } else {

        // ALL ACTIVE INTERNS
        // Each intern receives an independent notification row.

        recipients = activeInterns.map(intern => intern.id);

        if (recipients.length === 0) {
            showMessage(
                "No active interns available.",
                "danger"
            );
            return;
        }
    }

    setButtonLoading(button, true);

    try {
        const rows = recipients.map(recipientId => ({
            recipient_id: recipientId,
            title,
            message,
            notification_type: type,
            is_read: false,
            created_by: currentAdmin.id
        }));

        const { error } = await supabase
            .from("notifications")
            .insert(rows);

        if (error) throw error;

        $("notificationForm").reset();

        if ($("selectedInternsContainer")) {
            $("selectedInternsContainer").hidden = true;
        }

        if (notificationModal) {
            notificationModal.hide();
        }

        showMessage(
            `Notification sent successfully to ${recipients.length} intern(s)!`,
            "success"
        );

        await loadNotifications();

    } catch (error) {
        console.error("SEND NOTIFICATION ERROR:", error);

        showMessage(
            error.message || "Unable to send notification.",
            "danger"
        );

    } finally {
        setButtonLoading(button, false);
    }
}

// ==========================================
// DELETE NOTIFICATION
// ==========================================

async function deleteNotification(id) {
    if (!confirm("Are you sure you want to delete this notification?")) {
        return;
    }

    try {
        const { error } = await supabase
            .from("notifications")
            .delete()
            .eq("id", id)
            .eq("created_by", currentAdmin.id);

        if (error) throw error;

        showMessage(
            "Notification deleted successfully.",
            "success"
        );

        await loadNotifications();

    } catch (error) {
        console.error("DELETE NOTIFICATION ERROR:", error);

        showMessage(
            error.message || "Unable to delete notification.",
            "danger"
        );
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================

function setupEventListeners() {

    $("notificationForm")?.addEventListener(
        "submit",
        handleNotificationSubmit
    );

    $("notificationAudience")?.addEventListener("change", event => {
        if ($("selectedInternsContainer")) {
            $("selectedInternsContainer").hidden =
                event.target.value !== "selected";
        }
    });

    $("notificationSearch")?.addEventListener(
        "input",
        renderNotifications
    );

    $("notificationTypeFilter")?.addEventListener(
        "change",
        renderNotifications
    );

    $("refreshNotificationsButton")?.addEventListener(
        "click",
        async () => {
            await loadInterns();
            await loadNotifications();

            showMessage("Notifications refreshed.", "success");
        }
    );

    $("notificationList")?.addEventListener("click", event => {
        const button = event.target.closest(".delete-notification");

        if (button) {
            deleteNotification(button.dataset.id);
        }
    });

    $("logoutButton")?.addEventListener("click", logout);

    $("menuToggle")?.addEventListener("click", () => {
        $("sidebar")?.classList.toggle("active");
    });
}

// ==========================================
// START
// ==========================================

initializePage();
