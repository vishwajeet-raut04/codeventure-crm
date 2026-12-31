
import { supabase } from "../js/supabase-config.js";
import { getCurrentProfile, logout } from "../js/auth.js";

const $ = (id) => document.getElementById(id);

// =====================================
// LOAD INTERN PROFILE
// =====================================

async function loadInternProfile() {
    try {
        const profile = await getCurrentProfile();

        if (!profile) {
            window.location.href = "../login.html";
            return false;
        }

        if (profile.role !== "intern" || !profile.is_active) {
            window.location.href =
                profile.role === "admin"
                    ? "../admin-dashboard.html"
                    : "../login.html";
            return false;
        }

        const name = profile.full_name || "Intern";
        const initial = name.charAt(0).toUpperCase();

        if ($("internName")) {
            $("internName").textContent = name;
        }

        if ($("internAvatar")) {
            $("internAvatar").textContent = initial;
        }

        if ($("topbarAvatar")) {
            $("topbarAvatar").textContent = initial;
        }

        return true;

    } catch (error) {
        console.error("Profile Loading Error:", error);
        window.location.href = "../login.html";
        return false;
    }
}

// =====================================
// LOAD GOOGLE MEET LINK
// =====================================

async function loadGoogleMeetLink() {
    const message = $("internMeetMessage");
    const joinButton = $("internJoinMeetingButton");

    if (!message || !joinButton) return;

    message.textContent = "Loading meeting link...";
    joinButton.style.display = "none";

    try {
        const { data, error } = await supabase
            .from("company_settings")
            .select("google_meet_link")
            .eq("id", 1)
            .maybeSingle();

        if (error) throw error;

        const meetingLink = data?.google_meet_link?.trim();

        if (!meetingLink) {
            message.textContent =
                "Meeting link has not been added by Admin yet.";
            return;
        }

        let meetingURL;

        try {
            meetingURL = new URL(meetingLink);
        } catch {
            message.textContent =
                "The meeting link is invalid. Please contact Admin.";
            return;
        }

        if (
            meetingURL.protocol !== "https:" ||
            meetingURL.hostname !== "meet.google.com"
        ) {
            message.textContent =
                "The meeting link is invalid. Please contact Admin.";
            return;
        }

        joinButton.href = meetingURL.href;
        joinButton.style.display = "inline-flex";

        message.textContent =
            "Your Google Meet session link is ready.";

    } catch (error) {
        console.error("Google Meet Link Error:", error);

        message.textContent =
            "Unable to load meeting link. Please try again later.";
    }
}

// =====================================
// LOGOUT
// =====================================

function setupLogout() {
    const logoutButton = $("logoutButton");

    if (logoutButton) {
        logoutButton.addEventListener("click", async () => {
            await logout();
        });
    }
}

// =====================================
// MOBILE SIDEBAR
// =====================================

function setupSidebar() {
    const menuToggle = $("menuToggle");
    const sidebar = $("sidebar");

    if (menuToggle && sidebar) {
        menuToggle.addEventListener("click", () => {
            sidebar.classList.toggle("open");
        });
    }
}

// =====================================
// INITIALIZE PAGE
// =====================================

async function initializeGoogleMeetPage() {
    const isValidIntern = await loadInternProfile();

    if (!isValidIntern) return;

    setupLogout();
    setupSidebar();

    await loadGoogleMeetLink();
}

initializeGoogleMeetPage();
