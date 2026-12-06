"use client";
import { AreaLoader } from "@/components/ui/Loader";
import { AllCommunityModule, ModuleRegistry } from "ag-grid-community";
import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Drawer } from "antd";
import { Menu, X } from "lucide-react";
import { useIndexStore } from "@/store/index.store";
import { useTeamStore } from "@/store/team.store";
import SideBar from "@/components/Layout/SideBar";
import NavBar from "@/components/Layout/NavBar";
import { useRouteStore } from "@/store/routes.store";
import { useDepotStore } from "@/store/depots.store";
import { useVehicleStore } from "@/store/vehicle.store";
import { useAutoSyncTab } from "@/hooks/useAutoSyncTab";
import { useDispatchSocket } from "@/hooks/useDispatchSocket";
import { useDriverPresence } from "@/hooks/useDriverPresence";
import { useOnboardingStore } from "@/store/onboarding.store";
import { OnboardingModal } from "@/components/Onboarding";
import { useLocationMappingStore } from "@/store/location-mapping.store";
import { invalidateApiSession, syncApiSession } from "@/config/apiClient.config";
import { listenForSessionChange, sessionIdentity } from "@/lib/sessionChange";

function SessionBoundary({ identity, children }: { identity: string | null; children: React.ReactNode }) {
  const pathname = usePathname();
  const [initialIdentity] = useState(identity);
  const [reloading, setReloading] = useState(false);
  const isSignInPage = pathname === "/sign-in";
  const needsNavigation = initialIdentity !== identity || (identity === null ? !isSignInPage : isSignInPage);

  useLayoutEffect(() => listenForSessionChange(source => {
    invalidateApiSession();
    setReloading(true);
    if (source === "history") window.location.reload();
    else window.location.replace("/sign-in"); // The proxy uses the current shared cookie.
  }), []);

  useLayoutEffect(() => {
    if (!needsNavigation || reloading) return;
    invalidateApiSession();
    window.location.replace(identity ? "/dashboard" : "/sign-in");
  }, [needsNavigation, identity, reloading]);

  // A full navigation discards tenant stores, in-flight results, and route caches together.
  return needsNavigation || reloading ? <OpeningSyncnox /> : children;
}

function OpeningSyncnox() {
  return <div className="flex h-dvh w-full items-center justify-center bg-[#F7F8F7]">
    <AreaLoader text="Opening Syncnox" size={40} />
  </div>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { data, status } = useSession();
  if (status === "loading") return <OpeningSyncnox />;
  return <SessionBoundary identity={sessionIdentity(data)}><AppLayoutContent>{children}</AppLayoutContent></SessionBoundary>;
}

function AppLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isSignInPage = pathname === "/sign-in";
  const hasInitialized = useRef(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileMenuOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useDispatchSocket();
  const { data: session, status: sessionStatus } = useSession();
  useLayoutEffect(() => {
    if (sessionStatus !== "loading") syncApiSession(session);
  }, [session, sessionStatus]);
  useDriverPresence(session?.user?.tenant_id);
  const { setUser, clearUser } = useIndexStore();
  const { initializeTeams } = useTeamStore();
  const { initializeRoutes } = useRouteStore();
  const { initializeDepots } = useDepotStore();
  const { initializeVehicles } = useVehicleStore();
  const { fetchOnboardingStatus, onboarding, hasFetchedStatus } = useOnboardingStore();
  const { initializeLocationMappings } = useLocationMappingStore();

  // Register AG Grid modules on client side only to prevent hydration issues
  useEffect(() => {
    ModuleRegistry.registerModules([AllCommunityModule]);
  }, []);
  useAutoSyncTab();

  // Sync session with user store and fetch onboarding status once on mount / page refresh
  const hasFetchedOnboardingRef = useRef(false);

  useEffect(() => {
    if (session?.user && !isSignInPage) {
      setUser({
        id: session.user.id,
        email: session.user.email,
        tenant_id: session.user.tenant_id.toString(),
      });
      
      // Fetch latest onboarding status from backend DB once on mount / page refresh
      if (!hasFetchedOnboardingRef.current) {
        hasFetchedOnboardingRef.current = true;
        fetchOnboardingStatus().catch(() => {});
      }
    } else if (!session && sessionStatus !== "loading" && !isSignInPage) {
      // Session expired or user logged out
      clearUser();
    }
  }, [session, sessionStatus, isSignInPage, setUser, clearUser, fetchOnboardingStatus]);

  // Initialize shared resources for authenticated pages. Jobs are loaded by the active view.
  useEffect(() => {
    if (sessionStatus === "authenticated" && !isSignInPage && !hasInitialized.current) {
      hasInitialized.current = true;
      initializeTeams();
      initializeRoutes();
      initializeDepots();
      initializeVehicles();
      initializeLocationMappings();
    }
  }, [sessionStatus, isSignInPage, initializeTeams, initializeRoutes, initializeDepots, initializeVehicles, initializeLocationMappings]);

  if (isSignInPage) {
    return <>{children}</>;
  }

  // Show loading spinner while session is loading or while initial onboarding status API call is in-flight
  if (sessionStatus === "loading" || (session?.user && !hasFetchedStatus)) {
    return <OpeningSyncnox />;
  }

  return (
    <div className="flex h-dvh min-w-0 flex-col overflow-hidden lg:flex-row">
      <header className="flex h-14 shrink-0 items-center gap-0 border-b border-gray-200 bg-white px-3 lg:hidden">
        <button
          type="button"
          aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
          aria-controls="mobile-navigation"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((open) => !open)}
          className="flex h-11 w-11 shrink-0 items-center justify-center text-gray-700 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-primary"
        >
          {mobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
        <Link href="/dashboard" aria-label="Syncnox dashboard" onClick={() => setMobileMenuOpen(false)} className="flex min-h-11 items-center">
          <Image src="/syncnox.svg" alt="Syncnox" width={116} height={32} priority />
        </Link>
      </header>
      <div className="hidden h-full shrink-0 lg:block"><SideBar /></div>
      <Drawer
        id="mobile-navigation"
        aria-label="Mobile navigation"
        closable={false}
        rootStyle={{ top: 56, overflow: "hidden" }}
        placement="left"
        size={280}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        destroyOnHidden
        classNames={{ body: "!p-0" }}
        styles={{ body: { padding: 0, overflow: "hidden" }, wrapper: { maxWidth: "calc(100vw - 32px)" } }}
      >
        <SideBar mobile onNavigate={() => setMobileMenuOpen(false)} />
      </Drawer>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Suspense fallback={null}>
          <NavBar />
        </Suspense>
        <main className={`relative min-h-0 min-w-0 flex-1 overscroll-contain p-3 sm:p-4 ${pathname === "/settings/custom-fields" ? "flex flex-col overflow-hidden" : "overflow-y-auto"} ${pathname === "/plan" ? "!pt-2" : ""}`}>{children}</main>
      </div>
      {/* Onboarding overlay — full-page, shown only after status API has loaded and if not completed */}
      {onboarding && !onboarding.is_completed && <OnboardingModal />}
    </div>
  );
}
