import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";
import type { Session } from "next-auth";
import { getSession, signOut } from "next-auth/react";

const env = process.env.NEXT_PUBLIC_ENVIRONMENT;
const backendUrl = process.env.NEXT_PUBLIC_SERVER_URL;

// Determine baseURL
let baseURL = `${backendUrl}/api`;

// Local dev: FE+BE both on localhost → use proxy:3000/api-proxy → 8000
if (env === "development" && backendUrl?.includes("localhost")) {
  baseURL = "/api-proxy";
}

const apiClient = axios.create({
  baseURL,
  headers: { "Content-Type": "application/json" },
  timeout: 120000, // 2 minutes timeout for long-running optimization requests
});

let apiSession: Session | null | undefined;
let sessionLookup: Promise<void> | undefined;
let tokenRefresh: { generation: number; promise: Promise<string> } | undefined;
let authGeneration = 0;
let isSigningOut = false;

type AuthRequest = InternalAxiosRequestConfig & { _retry?: boolean; _authGeneration?: number };

export function syncApiSession(session: Session | null) {
  const sameUser = apiSession?.user?.id === session?.user?.id && apiSession?.user?.tenant_id === session?.user?.tenant_id;
  if (!sameUser) authGeneration++;
  // The provider can still hold the previous token after an Axios 401 refresh.
  if (sameUser && session && (apiSession?.expires_at ?? 0) > (session.expires_at ?? 0)) return;
  apiSession = session;
}

export async function getApiAccessToken(recoverMissingSession = false) {
  if (tokenRefresh?.generation === authGeneration) return tokenRefresh.promise;
  const previous = apiSession;
  if (previous === undefined || (previous === null && recoverMissingSession)
      || (previous?.expires_at && previous.refresh_token && previous.expires_at <= Date.now())) {
    sessionLookup ??= getSession({ broadcast: false }).then(session => {
      if (apiSession === previous) syncApiSession(session);
    }).finally(() => { sessionLookup = undefined; });
    await sessionLookup;
  }
  return apiSession?.access_token ?? null;
}

async function handleSignOut() {
  if (isSigningOut) return;
  isSigningOut = true;
  syncApiSession(null);

  try {
    console.log("🔒 Session expired - clearing stores and signing out");
    const { useIndexStore } = await import("@/store/index.store");
    useIndexStore.getState().clearUser();

    if (typeof window !== "undefined") {
      await signOut({ callbackUrl: "/sign-in", redirect: true });
    }
  } catch (err) {
    console.error("Error during sign out:", err);
    if (typeof window !== "undefined") {
      window.location.href = "/sign-in";
    }
  } finally {
    isSigningOut = false;
  }
}

apiClient.interceptors.request.use(
  async (config: AuthRequest) => {
    // Avoid attaching Authorization header to public auth endpoints
    if (config.url?.includes("/auth/refresh") || config.url?.includes("/auth/verify-credentials")) {
      return config;
    }

    // If an Authorization header was already explicitly provided on retry, preserve it
    if (config.headers?.Authorization && config._retry) {
      if (config._authGeneration !== undefined && config._authGeneration !== authGeneration) {
        throw new Error("The signed-in session changed before the request was retried.");
      }
      return config;
    }

    const generation = authGeneration;
    const hadSession = Boolean(apiSession);
    const token = await getApiAccessToken();
    if (hadSession && generation !== authGeneration) {
      throw new Error("The signed-in session changed before the request was sent.");
    }
    config._authGeneration = authGeneration;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest: AuthRequest | undefined = error.config;

    // Only handle 401 Unauthorized responses
    if (error.response?.status !== 401 || !originalRequest) {
      return Promise.reject(error.response?.data || error);
    }
    const generation = originalRequest._authGeneration ?? authGeneration;
    if (generation !== authGeneration) return Promise.reject(error.response?.data || error);

    // If this was already a retried request or a failed call to /auth/refresh, sign out
    if (originalRequest._retry || originalRequest.url?.includes("/auth/refresh")) {
      console.log("🔒 Retry or refresh endpoint failed with 401 - signing out");
      await handleSignOut();
      return Promise.reject(error.response?.data || error);
    }

    originalRequest._retry = true;
    try {
      const current = apiSession;
      if (current?.access_token && originalRequest.headers.Authorization !== `Bearer ${current.access_token}`) {
        // Another request already refreshed the token used by this failed request.
        originalRequest.headers.Authorization = `Bearer ${current.access_token}`;
        return apiClient(originalRequest);
      }
      if (!current?.refresh_token) throw new Error("No refresh token available to renew session");
      if (tokenRefresh?.generation !== generation) {
        const promise = axios.post(`${baseURL}/auth/refresh`, { refresh_token: current.refresh_token })
          .then(({ data }) => {
            if (!data.access_token) throw new Error("No access token returned by refresh endpoint");
            if (generation !== authGeneration) throw new Error("The signed-in session changed during refresh.");
            syncApiSession({ ...current, access_token: data.access_token,
              refresh_token: data.refresh_token ?? current.refresh_token,
              expires_at: Date.now() + (data.expires_in || 3600) * 1000, error: undefined });
            return apiSession!.access_token;
          }).finally(() => {
            if (tokenRefresh?.promise === promise) tokenRefresh = undefined;
          });
        tokenRefresh = { generation, promise };
      }
      const token = await tokenRefresh.promise;
      if (generation !== authGeneration) return Promise.reject(error.response?.data || error);
      originalRequest.headers.Authorization = `Bearer ${token}`;
      return apiClient(originalRequest);
    } catch (refreshErr) {
      console.error("🔒 Token refresh failed:", refreshErr);
      if (generation === authGeneration) await handleSignOut();
      return Promise.reject(error.response?.data || refreshErr);
    }
  }
);

export default apiClient;
