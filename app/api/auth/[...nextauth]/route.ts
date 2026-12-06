import { authForRequest } from "@/auth";
import { sessionCookies } from "@/lib/authSessionCookies";
import type { NextRequest } from "next/server";

export function GET(request: NextRequest) {
  return authForRequest(request).handlers.GET(request);
}

export async function POST(request: NextRequest) {
  const cookies = sessionCookies(request);
  const path = request.nextUrl.pathname;
  if (path === "/api/auth/callback/credentials") {
    const generation = crypto.randomUUID().replaceAll("-", "");
    const response = await authForRequest(request, cookies, generation).handlers.POST(request);
    const name = cookies.tokenName(generation);
    const createdSession = response.headers.getSetCookie().some(header => {
      const pair = header.split(";", 1)[0];
      const separator = pair.indexOf("=");
      const cookieName = pair.slice(0, separator);
      return separator >= 0 && separator < pair.length - 1 && (cookieName === name || cookieName.startsWith(`${name}.`));
    });
    if (createdSession) cookies.activate(response.headers, generation);
    return response;
  }

  if (path !== "/api/auth/signout") return authForRequest(request, cookies).handlers.POST(request);

  let form: FormData;
  try {
    form = await request.clone().formData();
  } catch {
    return Response.json({ error: "Invalid sign-out request." }, { status: 400 });
  }
  if (form.get("callbackUrl") !== "/sign-in") {
    return Response.json({ error: "Invalid sign-out destination." }, { status: 400 });
  }
  const version = form.get("sessionVersion");
  if (cookies.generation && (version ?? "legacy") !== cookies.generation) {
    return Response.json({ error: "The signed-in session changed." }, { status: 409 });
  }

  const response = await authForRequest(request, cookies).handlers.POST(request);
  const location = response.headers.get("Location")
    ?? (response.ok && request.headers.has("X-Auth-Return-Redirect")
      ? (await response.clone().json().catch(() => null))?.url : null);
  if (typeof location === "string") {
    const redirect = new URL(location, request.url);
    if (redirect.pathname === "/sign-in" && !redirect.search && !redirect.hash) cookies.deactivate(response.headers);
  }
  return response;
}
