"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigError } from "@/lib/supabase/config";

type AuthClient = {
  auth: {
    signInWithPassword: (credentials: { email: string; password: string }) => Promise<{ error: { message?: string } | null }>;
    signOut: () => Promise<{ error: unknown }>;
  };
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

  const { error } = await client.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/login?error=invalid");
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
