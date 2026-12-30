import { useSyncExternalStore } from "react";
import { createSession } from "./session";

/** The app's one session: TanStack Query client plus authenticated transport. */
export const session = createSession();

export type Tank = {
  _id: string;
  name: string;
  volumeLitres: number;
  // "" when unset.
  brand: string;
  model: string;
  fish: { name: string; count: number }[];
  plants: { name: string }[];
  // Derived by GET tanks and GET tanks/:tankId; a just-created Tank has none.
  photoUrl?: string | null;
  lastWaterChangeAt?: string | null;
  lastWaterTestAt?: string | null;
};
export type WaterTest = {
  _id: string;
  at: string;
  readings: Partial<Record<import("./parameters").Parameter, number>>;
  note?: string;
};
export type WaterChange = {
  _id: string;
  at: string;
  percent: number;
  note?: string;
};

const subscribe = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine);
}

/** `['tanks', tankId]` — shared by Tank detail and the forms under it. */
export const tankQuery = (tankId: string) => ({
  queryKey: ["tanks", tankId],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    session.request<Tank>(`tanks/${tankId}`, { signal }),
});

export const waterTestsQuery = (tankId: string) => ({
  queryKey: ["tanks", tankId, "water-tests"],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    session.request<WaterTest[]>(`tanks/${tankId}/water-tests`, { signal }),
});

export const waterChangesQuery = (tankId: string) => ({
  queryKey: ["tanks", tankId, "water-changes"],
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    session.request<WaterChange[]>(`tanks/${tankId}/water-changes`, { signal }),
});

/** Refresh the Dashboard's list alone, even while no screen shows it. */
export const refreshTanks = () =>
  session.client.invalidateQueries({
    queryKey: ["tanks"],
    exact: true,
    refetchType: "all",
  });

/** Refresh log-derived dates as well as the Tank's cached histories. */
export async function refreshTankLogs(tankId: string) {
  await Promise.all([
    session.client.invalidateQueries({
      queryKey: ["tanks", tankId],
      refetchType: "all",
    }),
    refreshTanks(),
  ]);
}
