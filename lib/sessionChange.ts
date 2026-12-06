const SESSION_CHANGE_KEY = "syncnox.session-change";

function openSessionChannel() {
  try {
    return typeof window.BroadcastChannel === "function" ? new window.BroadcastChannel(SESSION_CHANGE_KEY) : undefined;
  } catch {
    return undefined;
  }
}

export function notifySessionChange() {
  try {
    // The server remains the source of truth. Only an invalidation crosses tabs.
    window.localStorage.setItem(SESSION_CHANGE_KEY, `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  } catch {
    const channel = openSessionChannel();
    channel?.postMessage("changed");
    channel?.close();
  }
}

export function listenForSessionChange(onChange: (source: "tab" | "history") => void) {
  const listener = (event: StorageEvent) => {
    if (event.key === SESSION_CHANGE_KEY && event.newValue) onChange("tab");
  };
  const onPageShow = (event: PageTransitionEvent) => {
    // A document restored from the back-forward cache can have missed a session change.
    if (event.persisted) onChange("history");
  };
  const channel = openSessionChannel();
  if (channel) channel.onmessage = ({ data }) => { if (data === "changed") onChange("tab"); };
  window.addEventListener("storage", listener);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("pageshow", onPageShow);
    channel?.close();
  };
}

export function sessionIdentity(session: {
  user?: { id: string; tenant_id: number }; session_version?: string; error?: string;
} | null) {
  return session?.user && session.error !== "RefreshAccessTokenError"
    ? JSON.stringify([session.user.id, session.user.tenant_id, session.session_version ?? "legacy"]) : null;
}
