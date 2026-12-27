import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import { assertSupabaseConfig } from "./config";

const loadSupabaseServerClient = cache(async () => {
  const { url, anonKey } = assertSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(
    url,
    anonKey,
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            try {
              cookieStore.set(name, value, options);
            } catch (error) {
              if (!(error instanceof Error) || !error.message.includes("Server Action or Route Handler")) {
                throw error;
              }
            }
          }
        },
      },
    },
  );
});

export async function createSupabaseServerClient() {
  return loadSupabaseServerClient();
}

export function createSupabaseServiceRoleClient() {
  const { url } = assertSupabaseConfig();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
