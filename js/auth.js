
import { supabase } from './supabase-config.js';

// ==========================================
// AUTHENTICATION CONFIGURATION
// ==========================================

const ADMIN_EMAIL = 'Vishwajeetraut9921@gmail.com';

let signInPromise = null;
let profilePromise = null;
let cachedProfile = null;
let cachedProfileUserId = null;

// ==========================================
// NORMALIZE LOGIN ID
// ==========================================

export function normalizeLoginId(loginId) {
    return String(loginId || '')
        .trim()
        .toLowerCase();
}

// ==========================================
// SIGN IN
// ==========================================

export function signIn(loginId, password) {

    // Prevent duplicate login requests.
    if (signInPromise) {
        return Promise.reject(
            new Error('Login request is already processing. Please wait.')
        );
    }

    signInPromise = performSignIn(loginId, password)
        .finally(() => {
            signInPromise = null;
        });

    return signInPromise;
}

// ==========================================
// PERFORM LOGIN
// ==========================================

async function performSignIn(loginId, password) {

    const normalized = normalizeLoginId(loginId);

    if (!/^[a-z0-9._-]{3,50}$/.test(normalized)) {
        throw new Error('Invalid Login ID format.');
    }

    if (!password) {
        throw new Error('Please enter your password or PIN.');
    }

    // --------------------------------------
    // ADMIN LOGIN
    // --------------------------------------

    if (normalized === 'admin') {

        const { data, error } =
            await supabase.auth.signInWithPassword({
                email: ADMIN_EMAIL,
                password
            });

        if (error) throw error;

        const { data: profile, error: profileError } =
            await supabase
                .from('profiles')
                .select('id, login_id, role, is_active')
                .eq('id', data.user.id)
                .single();

        if (
            profileError ||
            !profile ||
            profile.role !== 'admin' ||
            profile.is_active !== true
        ) {

            await supabase.auth.signOut();

            throw new Error(
                'Admin account verification failed.'
            );
        }

        clearProfileCache();

        cachedProfile = profile;
        cachedProfileUserId = data.user.id;

        return {
            user: data.user,
            profile
        };
    }

    // --------------------------------------
    // INTERN LOGIN
    // --------------------------------------

    const { data, error } =
        await supabase.functions.invoke('intern-login', {
            body: {
                login_id: normalized,
                password
            }
        });

    if (error) throw error;

    if (
        !data?.success ||
        !data?.session?.access_token ||
        !data?.session?.refresh_token ||
        !data?.profile
    ) {
        throw new Error(
            data?.error || 'Intern login failed.'
        );
    }

    // Set Supabase Auth Session.

    const { data: sessionData, error: sessionError } =
        await supabase.auth.setSession({
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token
        });

    if (sessionError) throw sessionError;

    if (!sessionData?.user) {
        throw new Error(
            'Unable to establish login session.'
        );
    }

    clearProfileCache();

    cachedProfile = data.profile;
    cachedProfileUserId = sessionData.user.id;

    return {
        user: sessionData.user,
        profile: data.profile
    };
}

// ==========================================
// CLEAR PROFILE CACHE
// ==========================================

function clearProfileCache() {

    cachedProfile = null;
    cachedProfileUserId = null;
    profilePromise = null;

}

// ==========================================
// GET CURRENT PROFILE
// ==========================================

export async function getCurrentProfile() {

    try {

        // Read the existing session.
        // This avoids an additional getUser() Auth API request.

        const { data, error } =
            await supabase.auth.getSession();

        if (error || !data?.session?.user) {

            clearProfileCache();

            return null;
        }

        const user = data.session.user;

        // Reuse profile already fetched for this user.

        if (
            cachedProfile &&
            cachedProfileUserId === user.id &&
            cachedProfile.is_active === true
        ) {
            return cachedProfile;
        }

        // Prevent duplicate simultaneous profile requests.

        if (profilePromise) {
            return await profilePromise;
        }

        profilePromise = fetchCurrentProfile(user.id);

        return await profilePromise;

    } catch (error) {

        console.error(
            'GET CURRENT PROFILE ERROR:',
            error
        );

        clearProfileCache();

        return null;
    }
}

// ==========================================
// FETCH PROFILE FROM DATABASE
// ==========================================

async function fetchCurrentProfile(userId) {

    try {

        const { data: profile, error } =
            await supabase
                .from('profiles')
                .select('id, login_id, role, is_active')
                .eq('id', userId)
                .single();

        if (error || !profile) {

            clearProfileCache();

            return null;
        }

        if (profile.is_active !== true) {

            clearProfileCache();

            return null;
        }

        cachedProfile = profile;
        cachedProfileUserId = userId;

        return profile;

    } catch (error) {

        console.error(
            'FETCH PROFILE ERROR:',
            error
        );

        clearProfileCache();

        return null;

    } finally {

        profilePromise = null;

    }
}

// ==========================================
// AUTH STATE CHANGE
// ==========================================

supabase.auth.onAuthStateChange((event, session) => {

    if (
        event === 'SIGNED_OUT' ||
        event === 'USER_DELETED'
    ) {
        clearProfileCache();
        return;
    }

    if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED'
    ) {
        if (
            cachedProfileUserId &&
            cachedProfileUserId !== session?.user?.id
        ) {
            clearProfileCache();
        }
    }

});

// ==========================================
// ROOT URL
// ==========================================

function getRootPage(page) {

    return new URL(
        `/${page}`,
        window.location.origin
    ).href;

}

// ==========================================
// LOGOUT
// ==========================================

export async function logout() {

    clearProfileCache();

    const { error } = await supabase.auth.signOut();

    if (error) {

        console.error('LOGOUT ERROR:', error);

        throw error;
    }

    window.location.replace(
        getRootPage('login.html')
    );

}

// ==========================================
// REDIRECT BY ROLE
// ==========================================

export async function redirectByRole() {

    const profile = await getCurrentProfile();

    if (!profile) {

        await supabase.auth.signOut();

        window.location.replace(
            getRootPage('login.html')
        );

        return;
    }

    if (profile.role === 'admin') {

        window.location.replace(
            getRootPage('admin-dashboard.html')
        );

    } else if (profile.role === 'intern') {

        window.location.replace(
            getRootPage('intern-dashboard.html')
        );

    } else {

        await supabase.auth.signOut();

        window.location.replace(
            getRootPage('login.html')
        );

    }

}
