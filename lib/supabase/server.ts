import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { assertSupabaseConfig } from "./config";

export async function createSupabaseServerClient() {
  const { url, anonKey } = assertSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(
    url,
    anonKey,
    {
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
}
