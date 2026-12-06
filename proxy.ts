import { authForRequest } from "@/auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";


export async function proxy(request: NextRequest) {
  const session = await authForRequest(request).auth();
  const isSignInPage = request.nextUrl.pathname === "/sign-in";
  const signedIn = Boolean(session && session.error !== "RefreshAccessTokenError");
  if (signedIn === isSignInPage) {
    return NextResponse.redirect(new URL(signedIn ? "/dashboard" : "/sign-in", request.url), {
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  return NextResponse.next();
}

// Apply middleware to all routes except API routes, static files, and public assets
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
