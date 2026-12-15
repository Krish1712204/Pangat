import type { NextRequest } from "next/server";

import { redirectKeepingCookies, updateSession } from "@/lib/supabase/proxy";

// The fast first check. The real check is requireStaff() in every dashboard
// page and server action, so hiding links is never the only protection.
export async function proxy(request: NextRequest) {
  const { response, claims } = await updateSession(request);
  const path = request.nextUrl.pathname;

  const inDashboard = path === "/dashboard" || path.startsWith("/dashboard/");
  const signedIn = claims !== null;
  const mustSetPassword = claims?.app_metadata?.must_set_password === true;

  if (!signedIn && inDashboard) {
    const next = encodeURIComponent(path);
    return redirectKeepingCookies(request, response, `/sign-in?next=${next}`);
  }
  if (!signedIn && path === "/set-password") {
    return redirectKeepingCookies(request, response, "/sign-in");
  }
  if (signedIn && mustSetPassword && inDashboard) {
    return redirectKeepingCookies(request, response, "/set-password");
  }
  if (signedIn && (path === "/sign-in" || path === "/sign-up")) {
    const home = mustSetPassword ? "/set-password" : "/dashboard";
    return redirectKeepingCookies(request, response, home);
  }

  return response;
}

export const config = {
  matcher: [
    // Every path except Next.js files, the favicon, images, and the guest
    // pages under /t/: guests have no login, so there is nothing to refresh.
    "/((?!_next/static|_next/image|favicon.ico|t/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
