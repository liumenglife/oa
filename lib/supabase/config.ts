export const SUPABASE_CONFIG_ERROR_CODE = "SUPABASE_CONFIG_MISSING" as const;

export class SupabaseConfigError extends Error {
  code = SUPABASE_CONFIG_ERROR_CODE;

  constructor(message = "Supabase config missing") {
    super(message);
    this.name = "SupabaseConfigError";
  }
}

export function assertSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new SupabaseConfigError();
  }

  return { url, anonKey };
}

export function isSupabaseConfigError(error: unknown) {
  return error instanceof SupabaseConfigError || (typeof error === "object" && error !== null && "code" in error && error.code === SUPABASE_CONFIG_ERROR_CODE);
}
