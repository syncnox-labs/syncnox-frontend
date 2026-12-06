import type { NextRequest } from "next/server";

const generationPattern = /^[a-f0-9]{32}$/;
const browserMaxAge = 400 * 24 * 60 * 60;

export function sessionCookies(request: NextRequest) {
  const configuredUrl = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL;
  const secure = (configuredUrl ? new URL(configuredUrl).protocol : request.nextUrl.protocol) === "https:";
  const prefix = secure ? "__Host-syncnox." : "syncnox.";
  const selector = `${prefix}active-session`;
  const legacyDisabled = `${prefix}legacy-session-disabled`;
  const legacyToken = `${secure ? "__Secure-" : ""}authjs.session-token`;
  const tokenPrefix = `${prefix}session-token-`;
  const markerPrefix = `${prefix}session-active-`;
  const marker = (generation: string) => `${markerPrefix}${generation}`;
  const selected = request.cookies.get(selector)?.value;
  let generation: string | null = null;
  if (selected && generationPattern.test(selected) && request.cookies.get(marker(selected))?.value === "1") {
    generation = selected;
  } else if (selected === undefined && !request.cookies.has(legacyDisabled)) {
    generation = "legacy";
  }
  const tokenName = (version: string | null) => version === "legacy" ? legacyToken : `${tokenPrefix}${version ?? "inactive"}`;
  const options = { httpOnly: true, sameSite: "lax" as const, path: "/", secure };
  const cookie = (name: string, value: string, maxAge: number) =>
    `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

  return {
    generation,
    options,
    tokenName,
    activate(headers: Headers, version: string) {
      // Remove slots observed before this sign-in. Concurrent sign-ins use independent names.
      for (const { name } of request.cookies.getAll()) {
        if (name === legacyToken || name.startsWith(`${legacyToken}.`)
            || name.startsWith(tokenPrefix) || name.startsWith(markerPrefix)) {
          headers.append("Set-Cookie", cookie(name, "", 0));
        }
      }
      headers.append("Set-Cookie", cookie(marker(version), "1", browserMaxAge));
      headers.append("Set-Cookie", cookie(legacyDisabled, "1", browserMaxAge));
      headers.append("Set-Cookie", cookie(selector, version, browserMaxAge));
    },
    deactivate(headers: Headers) {
      if (generation === "legacy") headers.append("Set-Cookie", cookie(legacyDisabled, "1", browserMaxAge));
      else if (generation) headers.append("Set-Cookie", cookie(marker(generation), "", 0));
      // Never write the selector when signing out. Its value may already belong to a newer login.
    },
  };
}
