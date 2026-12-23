import { create } from "zustand";
import { hasArea, isAdmin, type Area, type Viewer } from "@/lib/accounts/access-map";
import { SITE_ACCESS_PATH } from "@/lib/app-boot";

const HTTP_UNAUTHORIZED = 401;

interface ViewerState {
  /** Null until the server answers. */
  viewer: Viewer | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const useViewerStore = create<ViewerState>((set) => ({
  viewer: null,
  refresh: async () => {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (response.status === HTTP_UNAUTHORIZED) {
        // Access was removed: leave the page so its live updates stop too.
        window.location.assign(SITE_ACCESS_PATH);
        return;
      }
      if (response.ok) set({ viewer: (await response.json()).viewer });
    } catch {
      // Offline: keep what we know and try again on the next check.
    }
  },
  signOut: async () => {
    await fetch("/api/site-access", { method: "DELETE" });
    window.location.assign(SITE_ACCESS_PATH);
  },
}));

/**
 * Hides what this account can't open; the server is what enforces it. Until the
 * account is known, links show (`true`) and data loads wait (pass `false`).
 */
export function useCan(area: Area, whileLoading = true): boolean {
  return useViewerStore((state) => (state.viewer ? hasArea(state.viewer, area) : whileLoading));
}
export const useIsAdmin = () => useViewerStore((state) => isAdmin(state.viewer));
