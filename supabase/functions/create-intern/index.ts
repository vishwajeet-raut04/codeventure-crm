
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      status: 200,
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");

    const publishableKeys = JSON.parse(
      Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}"
    );

    const secretKeys = JSON.parse(
      Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"
    );

    const anonKey = publishableKeys.default;
    const serviceKey = secretKeys.default;

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return jsonResponse({
        error: "Supabase configuration is missing.",
      }, 500);
    }

    const body = await req.json();

    const loginId =
      String(body.login_id || "").trim().toLowerCase();

    const password = String(body.password || "");

    if (!loginId || !password) {
      return jsonResponse({
        error: "Login ID and password are required.",
      }, 400);
    }

    // Privileged server-side client
    const adminClient = createClient(
      supabaseUrl,
      serviceKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Find intern by Login ID
    const { data: profile, error: profileError } =
      await adminClient
        .from("profiles")
        .select("id, full_name, login_id, role, is_active")
        .eq("login_id", loginId)
        .maybeSingle();

    if (profileError) {
      console.error("PROFILE LOOKUP ERROR:", profileError.message);
      return jsonResponse({
        error: "Unable to verify login details.",
      }, 500);
    }

    if (
      !profile ||
      profile.role !== "intern" ||
      profile.is_active !== true
    ) {
      return jsonResponse({
        error: "Invalid Login ID or password.",
      }, 401);
    }

    // Get the actual Auth email for this intern
    const { data: authUserData, error: authUserError } =
      await adminClient.auth.admin.getUserById(profile.id);

    if (authUserError || !authUserData.user?.email) {
      console.error("AUTH USER LOOKUP ERROR:", authUserError?.message);

      return jsonResponse({
        error: "Unable to verify login details.",
      }, 401);
    }

    // Verify password using Supabase Auth
    const loginClient = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { data: loginData, error: loginError } =
      await loginClient.auth.signInWithPassword({
        email: authUserData.user.email,
        password,
      });

    if (loginError || !loginData.session) {
      return jsonResponse({
        error: "Invalid Login ID or password.",
      }, 401);
    }

    console.log("INTERN LOGIN SUCCESS:", profile.id);

    return jsonResponse({
      success: true,
      message: "Login successful.",
      session: loginData.session,
      profile: {
        id: profile.id,
        full_name: profile.full_name,
        login_id: profile.login_id,
        role: profile.role,
      },
    });

  } catch (error) {
    console.error("INTERN LOGIN ERROR:", error);

    return jsonResponse({
      error: "Unable to process login request.",
    }, 500);
  }
});
