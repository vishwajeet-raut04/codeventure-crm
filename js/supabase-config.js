
import { createClient } from
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// New Supabase Project URL
const SUPABASE_URL =
    'https://zcpjzobyrjdnrdqcbfvw.supabase.co';

// Publishable Key
const SUPABASE_PUBLISHABLE_KEY =
    'sb_publishable_ukcWfuxincncevgwqexXzA_qDThj2iK';

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true
        }
    }
);
