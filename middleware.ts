import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const INVALID_SESSION_CODES = new Set([
  "refresh_token_not_found",
  "invalid_refresh_token",
  "session_not_found",
  "bad_jwt",
]);

function isInvalidSessionError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }
  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  if (INVALID_SESSION_CODES.has(code)) {
    return true;
  }
  const message = "message" in error && typeof error.message === "string" ? error.message.toLowerCase() : "";
  return message.includes("refresh token not found") || message.includes("invalid refresh token");
}

function clearSupabaseCookies(request: NextRequest, response: NextResponse) {
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("sb-")) {
      request.cookies.delete(cookie.name);
      response.cookies.delete(cookie.name);
    }
  }
}

export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  const hasSupabaseCookie = request.cookies.getAll().some((cookie) => cookie.name.startsWith("sb-"));
  if (!hasSupabaseCookie) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { error } = await supabase.auth.getUser();
  if (error && isInvalidSessionError(error)) {
    response = NextResponse.next({ request });
    clearSupabaseCookies(request, response);
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
