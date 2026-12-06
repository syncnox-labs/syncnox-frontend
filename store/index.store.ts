import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import apiClient from "@/config/apiClient.config";

export interface User {
  id: string;
  email: string;
  tenant_id: string;
}

export type TabKey =
  | "dashboard"
  | "jobs"
  | "routes"
  | "schedule" // /dashboard tabs
  | "add-jobs"
  | "unassigned-jobs" // /plan tabs
  | "team"
  | "vehicle" // /insights & /analytics tabs
  | "optimization"
  | "reports"
  | "api" // /schedule tabs
  | "depot"
  | "location_mapping"
  | "location"
  | "customer-messages";

interface UserState {
  user: User | null;
  isAuthenticated: boolean;
  currentTab: TabKey;
  sidebarNavigation: boolean;
  sidebarCollapsed: boolean;
  activeJobTemplate: string | null;
  setUser: (user: User) => void;
  clearUser: () => void;
  setCurrentTab: (tab: TabKey) => void;
  resetTab: (defaultTab: TabKey) => void;
  setSidebarNavigation: (value: boolean) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setActiveJobTemplate: (template: string) => void;
  updateActiveJobTemplate: (template: string) => Promise<void>;
  fetchTenant: () => Promise<void>;
}

export const useIndexStore = create<UserState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      currentTab: "dashboard",
      sidebarNavigation: false,
      sidebarCollapsed: false,
      activeJobTemplate: null,
      setUser: (user) => set({ user, isAuthenticated: true }),
      clearUser: () => set({ user: null, isAuthenticated: false }),
      setCurrentTab: (tab) => set({ currentTab: tab }),
      resetTab: (defaultTab) => set({ currentTab: defaultTab }),
      setSidebarNavigation: (value) => set({ sidebarNavigation: value }),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setActiveJobTemplate: (template) => set({ activeJobTemplate: template }),
      updateActiveJobTemplate: async (template) => {
        try {
          const response = await apiClient.patch("/tenant", {
            active_job_template: template
          });
          if (response.status === 200 || response.status === 204) {
            set({ activeJobTemplate: template });
          }
        } catch (error) {
          console.error("Failed to update active job template", error);
        }
      },
      fetchTenant: async () => {
        try {
          const response = await apiClient.get("/tenant");
          if (response.data && response.data.active_job_template) {
            set({ activeJobTemplate: response.data.active_job_template });
          }
        } catch (error) {
          console.error("Failed to fetch tenant info", error);
        }
      },
    }),
    {
      name: "user-storage",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        currentTab: state.currentTab,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
      merge: (persisted, current) => {
        // Older saves also contain account and tenant data. Hydrate only UI preferences.
        const preferences = persisted as Partial<Pick<UserState, "currentTab" | "sidebarCollapsed">> | undefined;
        return { ...current, currentTab: preferences?.currentTab ?? current.currentTab,
          sidebarCollapsed: preferences?.sidebarCollapsed ?? current.sidebarCollapsed };
      },
    }
  )
);
