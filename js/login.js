
import { supabase } from "./supabase-config.js";

// =====================================
// HTML ELEMENTS
// =====================================

const form = document.getElementById("loginForm");
const loginIdInput = document.getElementById("loginId");
const passwordInput = document.getElementById("password");
const loginButton = document.getElementById("loginButton");
const loginMessage = document.getElementById("loginMessage");
const togglePassword = document.getElementById("togglePassword");
const forgotPassword = document.getElementById("forgotPassword");

const ADMIN_EMAIL = "Vishwajeetraut9921@gmail.com";

// =====================================
// MESSAGE
// =====================================

function showMessage(message, type = "error") {
    if (!loginMessage) return;

    loginMessage.textContent = message;
    loginMessage.className = `login-message ${type}`;
}

// =====================================
// PASSWORD SHOW / HIDE
// =====================================

togglePassword?.addEventListener("click", () => {
    if (!passwordInput) return;

    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";

    togglePassword.innerHTML = show
        ? '<i class="bi bi-eye-slash"></i>'
        : '<i class="bi bi-eye"></i>';
});

// =====================================
// FORGOT PASSWORD - ADMIN ONLY
// =====================================

forgotPassword?.addEventListener("click", async (event) => {
    event.preventDefault();

    const loginId = loginIdInput.value.trim().toLowerCase();

    if (loginId !== "admin") {
        showMessage(
            "Please contact your administrator to reset your password."
        );
        return;
    }

    try {
        const { error } = await supabase.auth.resetPasswordForEmail(
            ADMIN_EMAIL,
            {
                redirectTo: window.location.origin + "/login.html"
            }
        );

        if (error) throw error;

        showMessage(
            "Password reset link sent to your registered email.",
            "success"
        );

    } catch (error) {
        console.error("PASSWORD RESET ERROR:", error);
        showMessage(error.message || "Unable to send reset link.");
    }
});

// =====================================
// EDGE FUNCTION ERROR DETAILS
// =====================================

async function getFunctionErrorDetails(error) {
    const details = {
        message: error?.message || "Edge Function request failed."
    };

    try {
        if (error?.context &&
            typeof error.context.clone === "function") {

            const response = error.context.clone();

            details.status = response.status;

            const responseBody =
                await response.json().catch(() => null);

            if (responseBody) {
                details.response = responseBody;

                details.message =
                    responseBody.debug?.message ||
                    responseBody.error ||
                    details.message;
            }
        }
    } catch (readError) {
        console.warn(
            "Could not read Edge Function error response:",
            readError
        );
    }

    return details;
}

// =====================================
// LOGIN
// =====================================

form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const loginId =
        loginIdInput.value.trim().toLowerCase();

    const password = passwordInput.value;

    showMessage("");

    if (!loginId || !password) {
        showMessage("Please enter Login ID and Password.");
        return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    try {
        let profile = null;

        // =====================================
        // ADMIN LOGIN
        // =====================================

        if (loginId === "admin") {

            const { data, error } =
                await supabase.auth.signInWithPassword({
                    email: ADMIN_EMAIL,
                    password
                });

            if (error) {
                throw new Error(
                    "Invalid Admin Login ID or Password."
                );
            }

            if (!data?.user) {
                throw new Error("Admin authentication failed.");
            }

            const {
                data: adminProfile,
                error: profileError
            } = await supabase
                .from("profiles")
                .select(
                    "id, full_name, login_id, role, is_active"
                )
                .eq("id", data.user.id)
                .maybeSingle();

            if (profileError) {
                await supabase.auth.signOut();

                console.error(
                    "ADMIN PROFILE FETCH ERROR:",
                    profileError
                );

                throw new Error(
                    "Unable to verify Admin profile."
                );
            }

            if (
                !adminProfile ||
                adminProfile.role !== "admin" ||
                adminProfile.is_active !== true ||
                String(adminProfile.login_id || "").toLowerCase() !== "admin"
            ) {
                await supabase.auth.signOut();

                throw new Error(
                    "Admin account verification failed."
                );
            }

            profile = adminProfile;

        } else {

            // =====================================
            // INTERN LOGIN - EDGE FUNCTION
            // =====================================

            const { data, error } =
                await supabase.functions.invoke("intern-login", {
                    body: {
                        login_id: loginId,
                        password: password
                    }
                });

            console.log(
                "INTERN LOGIN RESPONSE:",
                data
            );

            if (error) {
                const details =
                    await getFunctionErrorDetails(error);

                console.error(
                    "EDGE FUNCTION ERROR DETAILS:",
                    details
                );

                throw new Error(
                    details.response?.debug?.message ||
                    details.response?.error ||
                    details.message
                );
            }

            if (
                !data?.success ||
                !data?.session ||
                !data?.profile
            ) {
                console.error(
                    "LOGIN RESPONSE ERROR:",
                    data
                );

                throw new Error(
                    data?.debug?.message ||
                    data?.error ||
                    "Intern login failed."
                );
            }

            // =====================================
            // SAVE INTERN SESSION
            // =====================================

            const { error: sessionError } =
                await supabase.auth.setSession({
                    access_token: data.session.access_token,
                    refresh_token: data.session.refresh_token
                });

            if (sessionError) {
                console.error(
                    "SESSION SAVE ERROR:",
                    sessionError
                );

                throw new Error(
                    "Unable to create Intern login session."
                );
            }

            profile = data.profile;

            if (
                profile.role !== "intern" ||
                String(profile.login_id || "").toLowerCase() !== loginId
            ) {
                await supabase.auth.signOut();

                throw new Error(
                    "Intern account verification failed."
                );
            }
        }

        // =====================================
        // ROLE BASED REDIRECT
        // =====================================

        showMessage("Login successful!", "success");

        if (profile.role === "admin") {

            window.location.replace(
                "./admin-dashboard.html"
            );

        } else if (profile.role === "intern") {

            window.location.replace(
                "./intern-dashboard.html"
            );

        } else {

            await supabase.auth.signOut();

            throw new Error("Invalid account role.");
        }

    } catch (error) {

        console.error("LOGIN ERROR:", error);

        showMessage(
            error.message ||
            "Unable to login. Please try again."
        );

    } finally {

        loginButton.disabled = false;

        loginButton.innerHTML =
            '<span id="loginButtonText">Sign In</span> <i class="bi bi-arrow-right"></i>';
    }
});
