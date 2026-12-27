"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigError } from "@/lib/supabase/config";

type ProfileStatusQuery = {
  select: (columns: string) => ProfileStatusQuery;
  eq: (column: string, value: string) => ProfileStatusQuery;
  maybeSingle: () => Promise<{ data: { status?: string } | null; error: unknown }>;
};

type AuthClient = {
  auth: {
    signInWithPassword: (credentials: { email: string; password: string }) => Promise<{ data?: { user?: { id: string } | null }; error: { message?: string } | null }>;
    signOut: () => Promise<{ error: unknown }>;
  };
  from?: (table: string) => unknown;
};

export type LoginActionState = {
  error?: string;
};

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function loginWithClient(formData: FormData, client: AuthClient): Promise<never> {
  const email = formValue(formData, "email");
  const password = formValue(formData, "password");

  if (!email || !password) {
    redirect("/login?error=invalid");
  }

  const { data, error } = await client.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/login?error=invalid");
  }

  const signedInUserId = data?.user?.id;
  if (signedInUserId && client.from) {
    const profileResult = await (client.from("profiles") as ProfileStatusQuery)
      .select("status")
      .eq("user_id", signedInUserId)
      .maybeSingle();
    if (profileResult.data?.status === "disabled") {
      await client.auth.signOut();
      redirect("/login?error=disabled");
    }
  }

  revalidatePath("/", "layout");
  redirect("/workbench");
}

export async function loginAction(formData: FormData): Promise<void> {
  try {
    await loginWithClient(formData, await createSupabaseServerClient());
  } catch (error) {
    if (isSupabaseConfigError(error)) {
      redirect("/login?error=config");
    }

    throw error;
  }
}

export async function logoutWithClient(client: Pick<AuthClient, "auth">): Promise<never> {
  const { error } = await client.auth.signOut();
  if (error) {
    console.warn("auth.sign_out_failed", {
      message: error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? error.message : "unknown_error",
    });
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function logoutAction(): Promise<void> {
  try {
    await logoutWithClient(await createSupabaseServerClient());
  } catch (error) {
    if (isSupabaseConfigError(error)) {
      redirect("/login?error=config");
    }

    throw error;
  }
}
