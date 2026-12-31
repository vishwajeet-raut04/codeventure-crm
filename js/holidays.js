
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

const $ = (id) => document.getElementById(id);

let allHolidays = [];
let currentAdmin = null;

// =====================================
// INITIALIZATION
// =====================================

document.addEventListener("DOMContentLoaded", async () => {

    $("holidayForm").addEventListener("submit", saveHoliday);
    $("refreshHolidaysButton").addEventListener("click", loadHolidays);
    $("cancelEditButton").addEventListener("click", resetForm);
    $("holidaySearch").addEventListener("input", renderHolidays);

    $("logoutButton").addEventListener("click", async () => {
        await logout();
    });

    setupSidebar();

    await initializePage();
});

// =====================================
// ADMIN AUTHENTICATION
// =====================================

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

        if ($("adminName")) {
            $("adminName").textContent =
                currentAdmin.full_name || "Administrator";
        }

        await loadHolidays();

    } catch (error) {

        console.error("Admin initialization error:", error);

        showMessage(
            "Unable to initialize Holiday Management.",
            "danger"
        );
    }
}

// =====================================
// SIDEBAR MOBILE TOGGLE
// =====================================

function setupSidebar() {

    const menuToggle = $("menuToggle");
    const sidebar = $("sidebar");

    if (!menuToggle || !sidebar) return;

    menuToggle.addEventListener("click", () => {
        sidebar.classList.toggle("active");
    });

    document.addEventListener("click", (event) => {

        if (window.innerWidth <= 992) {

            const clickedInsideSidebar =
                sidebar.contains(event.target);

            const clickedToggle =
                menuToggle.contains(event.target);

            if (!clickedInsideSidebar && !clickedToggle) {
                sidebar.classList.remove("active");
            }
        }
    });
}

// =====================================
// LOAD HOLIDAYS
// =====================================

async function loadHolidays() {

    $("holidaysTableBody").innerHTML = `
        <tr>
            <td colspan="6" class="text-center py-4">
                <div class="spinner-border spinner-border-sm me-2"></div>
                Loading holidays...
            </td>
        </tr>
    `;

    try {

        const { data, error } = await supabase
            .from("company_holidays")
            .select("*")
            .order("holiday_date", { ascending: false });

        if (error) throw error;

        allHolidays = data || [];

        updateStats();
        renderHolidays();

    } catch (error) {

        console.error("Holiday load error:", error);

        $("holidaysTableBody").innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-danger py-4">
                    ${escapeHTML(error.message)}
                </td>
            </tr>
        `;
    }
}

// =====================================
// SEND NOTIFICATION TO ALL ACTIVE INTERNS
// =====================================

async function sendHolidayNotification({
    title,
    date,
    dayType,
    action
}) {

    console.log("Starting holiday notification:", {
        title,
        date,
        dayType,
        action
    });

    // Get all active interns

    const { data: interns, error: internError } = await supabase
        .from("profiles")
        .select("id, full_name, login_id")
        .eq("role", "intern")
        .eq("is_active", true);

    if (internError) {
        throw new Error(
            "Unable to load active interns: " + internError.message
        );
    }

    if (!interns || interns.length === 0) {
        console.warn("No active interns found.");
        return {
            sent: 0,
            failed: 0
        };
    }

    const isHoliday = dayType === "holiday";

    let notificationTitle = "";
    let notificationMessage = "";

    if (action === "added") {

        notificationTitle = isHoliday
            ? "New Holiday Announced"
            : "Working Day Announcement";

        notificationMessage = isHoliday
            ? `${title} is announced as a holiday on ${formatDate(date)}. There will be no regular lecture on this day.`
            : `${title} is scheduled as a working day on ${formatDate(date)}. Regular lecture activities will continue.`;

    } else if (action === "updated") {

        notificationTitle = "Schedule Updated";

        notificationMessage = isHoliday
            ? `${title} on ${formatDate(date)} has been updated as a holiday. There will be no regular lecture on this day.`
            : `${title} on ${formatDate(date)} has been updated as a working day. Regular lecture activities will continue.`;

    } else if (action === "deleted") {

        notificationTitle = "Holiday Schedule Cancelled";

        notificationMessage = `${title} scheduled for ${formatDate(date)} has been removed from the company holiday schedule. Please check the updated schedule.`;
    }

    // Create one notification per intern

    const notifications = interns.map(intern => ({
        recipient_id: intern.id,
        title: notificationTitle,
        message: notificationMessage,
        notification_type: "announcement",
        is_read: false,
        created_by: currentAdmin.id
    }));

    // Insert notifications

    const { data, error } = await supabase
        .from("notifications")
        .insert(notifications)
        .select("id, recipient_id");

    if (error) {
        throw new Error(
            "Holiday saved, but notification failed: " + error.message
        );
    }

    console.log(
        `Holiday notifications sent successfully: ${data?.length || 0}`
    );

    return {
        sent: data?.length || 0,
        failed: 0
    };
}

// =====================================
// SAVE / UPDATE HOLIDAY
// =====================================

async function saveHoliday(event) {

    event.preventDefault();

    const id = $("holidayId").value;
    const holidayDate = $("holidayDate").value;
    const title = $("holidayTitle").value.trim();
    const dayType = $("dayType").value;

    if (!holidayDate || !title) {
        showMessage(
            "Please enter date and title.",
            "warning"
        );
        return;
    }

    if (!["holiday", "working_day"].includes(dayType)) {
        showMessage("Invalid day type.", "warning");
        return;
    }

    const existingHoliday = id
        ? allHolidays.find(item => item.id === id)
        : null;

    const payload = {
        holiday_date: holidayDate,
        title,
        day_type: dayType
    };

    const button = $("saveHolidayButton");

    button.disabled = true;
    button.textContent = "Saving...";

    try {

        let result;

        if (id) {

            result = await supabase
                .from("company_holidays")
                .update(payload)
                .eq("id", id)
                .select()
                .single();

        } else {

            payload.created_by = currentAdmin.id;

            result = await supabase
                .from("company_holidays")
                .insert(payload)
                .select()
                .single();
        }

        if (result.error) throw result.error;

        const savedHoliday = result.data;

        // Send notifications after successful save

        try {

            const notificationResult =
                await sendHolidayNotification({
                    title: savedHoliday.title,
                    date: savedHoliday.holiday_date,
                    dayType: savedHoliday.day_type,
                    action: id ? "updated" : "added"
                });

            showMessage(
                `${id ? "Schedule updated" : "Schedule added"} successfully. Notification sent to ${notificationResult.sent} active interns.`,
                "success"
            );

        } catch (notificationError) {

            console.error(
                "Holiday notification error:",
                notificationError
            );

            showMessage(
                `Holiday saved successfully, but notification could not be sent. Error: ${notificationError.message}`,
                "warning"
            );
        }

        resetForm();

        await loadHolidays();

    } catch (error) {

        console.error("Save holiday error:", error);

        if (error.code === "23505") {

            showMessage(
                "This date already has an entry. Please edit the existing record.",
                "warning"
            );

        } else {

            showMessage(
                error.message || "Unable to save holiday.",
                "danger"
            );
        }

    } finally {

        button.disabled = false;

        button.innerHTML =
            '<i class="bi bi-save me-1"></i> Save';
    }
}

// =====================================
// RENDER HOLIDAY TABLE
// =====================================

function renderHolidays() {

    const search = $("holidaySearch").value
        .trim()
        .toLowerCase();

    const filtered = allHolidays.filter(item => {

        const date = String(item.holiday_date || "");
        const title = String(item.title || "").toLowerCase();

        return date.includes(search) || title.includes(search);
    });

    if (!filtered.length) {

        $("holidaysTableBody").innerHTML = `
            <tr>
                <td colspan="6" class="text-center text-muted py-4">
                    <i class="bi bi-calendar-x fs-3 d-block mb-2"></i>
                    No holiday records found.
                </td>
            </tr>
        `;

        return;
    }

    $("holidaysTableBody").innerHTML = filtered.map((item, index) => {

        const date = parseLocalDate(item.holiday_date);

        const dayName = date
            ? date.toLocaleDateString("en-IN", {
                weekday: "long"
            })
            : "-";

        const isHoliday = item.day_type === "holiday";

        return `
            <tr>

                <td>${index + 1}</td>

                <td>${escapeHTML(item.holiday_date)}</td>

                <td>${escapeHTML(dayName)}</td>

                <td>${escapeHTML(item.title)}</td>

                <td>
                    ${
                        isHoliday
                        ? '<span class="badge bg-danger">Holiday</span>'
                        : '<span class="badge bg-primary">Working Day</span>'
                    }
                </td>

                <td>

                    <button
                        class="btn btn-sm btn-outline-primary me-1"
                        data-action="edit"
                        data-id="${escapeHTML(item.id)}"
                        title="Edit">

                        <i class="bi bi-pencil"></i>

                    </button>

                    <button
                        class="btn btn-sm btn-outline-danger"
                        data-action="delete"
                        data-id="${escapeHTML(item.id)}"
                        title="Delete">

                        <i class="bi bi-trash"></i>

                    </button>

                </td>

            </tr>
        `;

    }).join("");

    document
        .querySelectorAll("#holidaysTableBody button[data-action]")
        .forEach(button => {

            button.addEventListener("click", () => {

                const id = button.dataset.id;

                if (button.dataset.action === "edit") {
                    editHoliday(id);
                }

                if (button.dataset.action === "delete") {
                    deleteHoliday(id);
                }

            });
        });
}

// =====================================
// EDIT HOLIDAY
// =====================================

function editHoliday(id) {

    const item = allHolidays.find(
        holiday => holiday.id === id
    );

    if (!item) return;

    $("holidayId").value = item.id;
    $("holidayDate").value = item.holiday_date;
    $("holidayTitle").value = item.title;
    $("dayType").value = item.day_type;

    $("formHeading").innerHTML = `
        <i class="bi bi-pencil-square me-2"></i>
        Edit Holiday / Working Day
    `;

    $("saveHolidayButton").innerHTML = `
        <i class="bi bi-save me-1"></i>
        Update
    `;

    $("cancelEditButton").classList.remove("d-none");

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}

// =====================================
// DELETE HOLIDAY
// =====================================

async function deleteHoliday(id) {

    const item = allHolidays.find(
        holiday => holiday.id === id
    );

    if (!item) return;

    const confirmed = confirm(
        `Are you sure you want to delete "${item.title}" on ${item.holiday_date}?`
    );

    if (!confirmed) return;

    try {

        const { error } = await supabase
            .from("company_holidays")
            .delete()
            .eq("id", id);

        if (error) throw error;

        // Notify interns after successful deletion

        try {

            const result = await sendHolidayNotification({
                title: item.title,
                date: item.holiday_date,
                dayType: item.day_type,
                action: "deleted"
            });

            showMessage(
                `Schedule deleted. Cancellation notification sent to ${result.sent} active interns.`,
                "success"
            );

        } catch (notificationError) {

            console.error(
                "Cancellation notification error:",
                notificationError
            );

            showMessage(
                `Schedule deleted, but cancellation notification failed: ${notificationError.message}`,
                "warning"
            );
        }

        await loadHolidays();

    } catch (error) {

        console.error("Delete holiday error:", error);

        showMessage(
            error.message || "Unable to delete holiday.",
            "danger"
        );
    }
}

// =====================================
// RESET FORM
// =====================================

function resetForm() {

    $("holidayForm").reset();

    $("holidayId").value = "";

    $("formHeading").innerHTML = `
        <i class="bi bi-calendar-plus me-2"></i>
        Add Holiday / Working Day
    `;

    $("saveHolidayButton").innerHTML = `
        <i class="bi bi-save me-1"></i>
        Save
    `;

    $("cancelEditButton").classList.add("d-none");
}

// =====================================
// UPDATE STATISTICS
// =====================================

function updateStats() {

    const today = getLocalDateString();

    const holidays = allHolidays.filter(
        item => item.day_type === "holiday"
    );

    const workingOverrides = allHolidays.filter(
        item => item.day_type === "working_day"
    );

    const upcoming = holidays.filter(
        item => item.holiday_date >= today
    );

    $("totalHolidays").textContent = holidays.length;

    $("totalWorkingOverrides").textContent =
        workingOverrides.length;

    $("upcomingHolidays").textContent =
        upcoming.length;
}

// =====================================
// MESSAGE
// =====================================

function showMessage(message, type = "info") {

    $("holidayMessage").innerHTML = `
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

// =====================================
// DATE HELPERS
// =====================================

function parseLocalDate(value) {

    if (!value) return null;

    const [year, month, day] = value
        .split("-")
        .map(Number);

    if (!year || !month || !day) return null;

    return new Date(year, month - 1, day);
}

function formatDate(value) {

    const date = parseLocalDate(value);

    if (!date) return value;

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });
}

function getLocalDateString() {

    const now = new Date();

    const year = now.getFullYear();

    const month = String(now.getMonth() + 1)
        .padStart(2, "0");

    const day = String(now.getDate())
        .padStart(2, "0");

    return `${year}-${month}-${day}`;
}

// =====================================
// HTML SECURITY
// =====================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}
