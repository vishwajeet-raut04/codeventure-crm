
import { supabase } from "./supabase-config.js";

// ==========================================
// CODEVENTURE - INTERN NOTIFICATIONS
// ==========================================

let currentUser = null;
let allNotifications = [];

const $ = (id) => document.getElementById(id);

function escapeHTML(value) {
    const div = document.createElement("div");
    div.textContent = value ?? "";
    return div.innerHTML;
}

function formatDate(date) {
    if (!date) return "";

    const parsed = new Date(date);

    if (isNaN(parsed.getTime())) return "";

    return parsed.toLocaleString("en-IN", {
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

    element.innerHTML = `
        <div class="alert alert-${type} alert-dismissible fade show">
            ${escapeHTML(message)}
            <button type="button" class="btn-close"
                data-bs-dismiss="alert"></button>
        </div>
    `;
}

// ==========================================
// NOTIFICATION TYPE DESIGN
// ==========================================

function getNotificationStyle(type, title) {
    const value = `${type || ""} ${title || ""}`.toLowerCase();

    if (value.includes("holiday")) {
        return {
            icon: "bi-calendar2-check",
            color: "success",
            label: "Holiday Update"
        };
    }

    if (value.includes("payment")) {
        return {
            icon: "bi-wallet2",
            color: "warning",
            label: "Payment"
        };
    }

    if (value.includes("task")) {
        return {
            icon: "bi-list-task",
            color: "primary",
            label: "Task Update"
        };
    }

    if (value.includes("certificate")) {
        return {
            icon: "bi-award",
            color: "info",
            label: "Certificate"
        };
    }

    return {
        icon: "bi-bell",
        color: "secondary",
        label: "Announcement"
    };
}

// ==========================================
// LOAD NOTIFICATIONS
// ==========================================

async function loadInternNotifications() {

    const dashboardContainer = $("myNotifications");
    const pageContainer = $("notificationList");

    if (!dashboardContainer && !pageContainer) return;

    const container = pageContainer || dashboardContainer;

    container.innerHTML = `
        <div class="text-center text-muted py-4">
            <span class="spinner-border spinner-border-sm me-2"></span>
            Loading notifications...
        </div>
    `;

    try {
        const {
            data: { user },
            error: authError
        } = await supabase.auth.getUser();

        if (authError) throw authError;
        if (!user) throw new Error("Please login again.");

        currentUser = user;

        const { data, error } = await supabase
            .from("notifications")
            .select(`
                id,
                recipient_id,
                title,
                message,
                notification_type,
                is_read,
                created_at
            `)
            .or(`recipient_id.eq.${user.id},recipient_id.is.null`)
            .order("created_at", { ascending: false });

        if (error) throw error;

        allNotifications = data || [];

        renderNotifications();

    } catch (error) {
        console.error("NOTIFICATIONS ERROR:", error);

        container.innerHTML = `
            <div class="alert alert-danger">
                ${escapeHTML(error.message)}
            </div>
        `;
    }
}

// ==========================================
// RENDER
// ==========================================

function renderNotifications() {

    if ($("notificationList")) {
        renderFullNotifications();
        updateNotificationStats();
        return;
    }

    if ($("myNotifications")) {
        renderDashboardNotifications();
        updateNotificationStats();
    }
}

// ==========================================
// DASHBOARD
// ==========================================

function renderDashboardNotifications() {

    const container = $("myNotifications");
    if (!container) return;

    const notifications = allNotifications.slice(0, 5);

    if (!notifications.length) {
        container.innerHTML = `
            <div class="text-center py-4 text-muted">
                <i class="bi bi-bell-slash fs-2"></i>
                <h6 class="mt-2">No Notifications</h6>
            </div>
        `;
        return;
    }

    container.innerHTML = notifications.map(item => {
        const style = getNotificationStyle(
            item.notification_type,
            item.title
        );

        return `
            <div class="p-3 mb-2 border rounded
                ${!item.is_read ? "border-primary" : ""}">

                <div class="d-flex gap-3 align-items-start">

                    <div class="text-${style.color} fs-4">
                        <i class="bi ${style.icon}"></i>
                    </div>

                    <div class="flex-grow-1">

                        <div class="d-flex justify-content-between gap-2">
                            <h6 class="mb-1">
                                ${escapeHTML(item.title)}
                            </h6>

                            ${!item.is_read
                                ? '<span class="badge bg-primary">New</span>'
                                : ""}
                        </div>

                        <p class="text-muted mb-1">
                            ${escapeHTML(item.message)}
                        </p>

                        <small class="text-secondary">
                            ${formatDate(item.created_at)}
                        </small>

                    </div>
                </div>
            </div>
        `;
    }).join("");
}

// ==========================================
// FULL NOTIFICATIONS PAGE
// ==========================================

function renderFullNotifications() {

    const container = $("notificationList");
    if (!container) return;

    const search = ($("notificationSearch")?.value || "")
        .toLowerCase();

    const filter = $("notificationFilter")?.value || "all";

    let notifications = [...allNotifications];

    if (search) {
        notifications = notifications.filter(item =>
            (item.title || "").toLowerCase().includes(search) ||
            (item.message || "").toLowerCase().includes(search)
        );
    }

    if (filter === "unread") {
        notifications = notifications.filter(item => !item.is_read);
    }

    if (filter === "read") {
        notifications = notifications.filter(item => item.is_read);
    }

    if (!notifications.length) {
        container.innerHTML = `
            <div class="text-center py-5 text-muted">
                <i class="bi bi-bell-slash fs-2"></i>
                <h6 class="mt-2">No Notifications Found</h6>
                <p class="mb-0">No messages match your search.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = notifications.map(item => {

        const style = getNotificationStyle(
            item.notification_type,
            item.title
        );

        const canMarkRead =
            !item.is_read &&
            item.recipient_id === currentUser?.id;

        return `
            <div class="card mb-3
                ${!item.is_read ? "border-primary" : "border-0 shadow-sm"}">

                <div class="card-body">

                    <div class="d-flex gap-3 align-items-start">

                        <div class="rounded bg-light p-3
                            text-${style.color} fs-4">
                            <i class="bi ${style.icon}"></i>
                        </div>

                        <div class="flex-grow-1">

                            <div class="d-flex justify-content-between
                                align-items-start gap-2 flex-wrap">

                                <div>
                                    <span class="badge bg-${style.color} mb-2">
                                        ${style.label}
                                    </span>

                                    <h6 class="fw-bold mb-2">
                                        ${escapeHTML(item.title)}
                                    </h6>
                                </div>

                                ${item.is_read
                                    ? '<span class="badge bg-secondary">Read</span>'
                                    : '<span class="badge bg-primary">Unread</span>'}
                            </div>

                            <p class="text-muted mb-2">
                                ${escapeHTML(item.message)}
                            </p>

                            <small class="text-secondary">
                                <i class="bi bi-clock me-1"></i>
                                ${formatDate(item.created_at)}
                            </small>

                            ${canMarkRead ? `
                                <div>
                                    <button
                                        class="btn btn-sm btn-outline-primary mt-3"
                                        data-mark-read="${escapeHTML(item.id)}">
                                        <i class="bi bi-check2 me-1"></i>
                                        Mark as Read
                                    </button>
                                </div>
                            ` : ""}

                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join("");

    container.querySelectorAll("[data-mark-read]").forEach(button => {
        button.addEventListener("click", () => {
            markAsRead(button.dataset.markRead);
        });
    });
}

// ==========================================
// STATISTICS
// ==========================================

function updateNotificationStats() {

    const total = allNotifications.length;

    const unread = allNotifications.filter(
        item => !item.is_read
    ).length;

    const read = total - unread;

    if ($("totalNotifications")) {
        $("totalNotifications").textContent = total;
    }

    if ($("unreadNotifications")) {
        $("unreadNotifications").textContent = unread;
    }

    if ($("readNotifications")) {
        $("readNotifications").textContent = read;
    }

    if ($("unreadBadge")) {
        $("unreadBadge").textContent = unread;
        $("unreadBadge").hidden = unread === 0;
    }
}

// ==========================================
// MARK AS READ
// ==========================================

async function markAsRead(notificationId) {

    try {
        const notification = allNotifications.find(
            item => item.id === notificationId
        );

        if (!notification || notification.is_read) return;

        if (notification.recipient_id !== currentUser.id) {
            showMessage(
                "This shared announcement cannot be marked individually.",
                "info"
            );
            return;
        }

        const { error } = await supabase
            .from("notifications")
            .update({ is_read: true })
            .eq("id", notificationId)
            .eq("recipient_id", currentUser.id);

        if (error) throw error;

        notification.is_read = true;

        renderNotifications();

        showMessage("Notification marked as read.", "success");

    } catch (error) {
        console.error(error);
        showMessage(error.message, "danger");
    }
}

// ==========================================
// MARK ALL AS READ
// ==========================================

async function markAllAsRead() {

    try {
        if (!currentUser) return;

        const unreadIds = allNotifications
            .filter(item =>
                !item.is_read &&
                item.recipient_id === currentUser.id
            )
            .map(item => item.id);

        if (!unreadIds.length) {
            showMessage("No personal unread notifications.", "info");
            return;
        }

        const { error } = await supabase
            .from("notifications")
            .update({ is_read: true })
            .in("id", unreadIds)
            .eq("recipient_id", currentUser.id);

        if (error) throw error;

        allNotifications = allNotifications.map(item =>
            unreadIds.includes(item.id)
                ? { ...item, is_read: true }
                : item
        );

        renderNotifications();

        showMessage(
            "All personal notifications marked as read.",
            "success"
        );

    } catch (error) {
        console.error(error);
        showMessage(error.message, "danger");
    }
}

// ==========================================
// EVENTS
// ==========================================

function setupNotificationEvents() {

    $("notificationSearch")?.addEventListener(
        "input",
        renderNotifications
    );

    $("notificationFilter")?.addEventListener(
        "change",
        renderNotifications
    );

    $("refreshNotificationsButton")?.addEventListener(
        "click",
        loadInternNotifications
    );

    $("markAllReadButton")?.addEventListener(
        "click",
        markAllAsRead
    );
}

// ==========================================
// INITIALIZE
// ==========================================

function initializeNotifications() {
    setupNotificationEvents();
    loadInternNotifications();
}

if (document.readyState === "loading") {
    document.addEventListener(
        "DOMContentLoaded",
        initializeNotifications
    );
} else {
    initializeNotifications();
}
