
import { supabase } from "./supabase-config.js";
import { getCurrentProfile, logout } from "./auth.js";

// =====================================
// HELPER FUNCTIONS
// =====================================

function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent = value || "-";
    }
}

function getInitials(name) {
    if (!name) return "I";

    return name
        .trim()
        .split(/\s+/)
        .map(word => word[0])
        .join("")
        .substring(0, 2)
        .toUpperCase();
}

function formatDate(date) {
    if (!date) return "-";

    const parsedDate = new Date(date);

    if (isNaN(parsedDate.getTime())) return "-";

    return parsedDate.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

// =====================================
// LOAD INTERN PROFILE
// =====================================

async function loadInternProfile() {

    const message = document.getElementById("profileMessage");

    try {

        if (message) {
            message.textContent = "Loading profile...";
            message.className = "text-muted";
        }

        // Get logged-in profile
        const profile = await getCurrentProfile();

        if (!profile) {
            window.location.replace("../login.html");
            return;
        }

        // Validate intern account
        if (profile.role !== "intern" || !profile.is_active) {
            window.location.replace("../login.html");
            return;
        }

        // Get authenticated user email
        const {
            data: { user },
            error: authError
        } = await supabase.auth.getUser();

        if (authError) throw authError;

        if (!user) {
            window.location.replace("../login.html");
            return;
        }

        // Get intern details
        const { data: intern, error: internError } =
            await supabase
                .from("intern_details")
                .select(`
                    phone,
                    address,
                    course,
                    joining_date,
                    duration_months,
                    status
                `)
                .eq("id", profile.id)
                .maybeSingle();

        if (internError) throw internError;

        // PERSONAL DETAILS

        const fullName = profile.full_name || "Intern";
        const initials = getInitials(fullName);

        setText("profileName", fullName);
        setText("profileLoginId", `Login ID: ${profile.login_id || "-"}`);

        setText("fullName", fullName);
        setText("email", user.email || "-");
        setText("loginId", profile.login_id || "-");
        setText("phone", intern?.phone || "-");
        setText("address", intern?.address || "-");

        // INTERNSHIP DETAILS

        setText("course", intern?.course || "-");

        setText(
            "joiningDate",
            formatDate(intern?.joining_date)
        );

        setText(
            "duration",
            intern?.duration_months
                ? `${intern.duration_months} Months`
                : "-"
        );

        setText(
            "internStatus",
            intern?.status || "-"
        );

        // ACCOUNT STATUS

        setText(
            "accountStatus",
            profile.is_active ? "Active" : "Inactive"
        );

        // AVATARS

        setText("profileAvatar", initials);
        setText("sidebarAvatar", initials);
        setText("sidebarName", fullName);

        if (message) {
            message.textContent = "";
        }

    } catch (error) {

        console.error("PROFILE LOAD ERROR:", error);

        if (message) {
            message.textContent =
                "Unable to load profile details. Please refresh the page.";
            message.className = "text-danger";
        }
    }
}

// =====================================
// LOGOUT
// =====================================

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {

    logoutButton.addEventListener("click", async () => {

        const confirmLogout = confirm(
            "Are you sure you want to logout?"
        );

        if (!confirmLogout) return;

        logoutButton.disabled = true;

        try {
            await logout();
        } catch (error) {
            console.error("LOGOUT ERROR:", error);
            alert("Unable to logout. Please try again.");
            logoutButton.disabled = false;
        }

    });
}

// =====================================
// MOBILE SIDEBAR
// =====================================

const menuToggle = document.getElementById("menuToggle");
const sidebar = document.getElementById("sidebar");

if (menuToggle && sidebar) {

    menuToggle.addEventListener("click", () => {
        sidebar.classList.toggle("open");
    });

}

// =====================================
// INITIALIZE
// =====================================

document.addEventListener("DOMContentLoaded", () => {
    loadInternProfile();
});
