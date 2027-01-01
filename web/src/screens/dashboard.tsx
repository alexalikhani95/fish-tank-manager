import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Settings2 as SettingsIcon } from "lucide-react";
import { Link, useLocation, useOutletContext } from "react-router";
import { refreshTanks, session, type Tank } from "../client";
import type { User } from "../session";
import { formatDayAgo } from "../day";
import { formatVolume } from "../volume";
import { IconLink } from "../components/icon-link";
import { TankImage } from "../components/tank-photo";
import { Title } from "../components/title";
import { Unavailable } from "../components/unavailable";

export function Dashboard() {
  const user = useOutletContext<User>();
  const tanks = useQuery({
    queryKey: ["tanks"],
    queryFn: ({ signal }) => session.request<Tank[]>("tanks", { signal }),
  });
  const removed = (
    useLocation().state as {
      removedTank?: { id: string; message: string };
    } | null
  )?.removedTank;
  useEffect(() => {
    if (!removed) return;
    // Here, not where it was deleted: a screen still showing the Tank would refetch it.
    session.client.removeQueries({ queryKey: ["tanks", removed.id] });
    void refreshTanks();
  }, [removed]);
  // The cached list may still hold it until that refresh arrives.
  const shown = tanks.data?.filter((tank) => tank._id !== removed?.id) ?? [];
  return (
    <section>
      <Title
        action={
          <IconLink to="/settings" label="Settings" icon={SettingsIcon} />
        }
      >
        Your Tanks
      </Title>
      {removed && (
        <p
          role="status"
          className="mb-6 rounded-md bg-pale-blue p-4 break-words"
        >
          {removed.message}
        </p>
      )}
      <p className="mb-6">
        <Link to="/tanks/new">Add Tank</Link>
      </p>
      {tanks.isPending ? (
        <p role="status">Loading your Tanks…</p>
      ) : tanks.isError && !tanks.data ? (
        <Unavailable what="your Tanks" retry={() => void tanks.refetch()} />
      ) : shown.length === 0 ? (
        <div className="rounded-md bg-white p-4">
          <p className="font-semibold">No Tanks yet</p>
          <p>Add your first Tank to start its log.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((tank) => (
            <li key={tank._id}>
              <Link
                to={`/tanks/${tank._id}`}
                className="flex flex-col items-start rounded-md border border-mist bg-white p-4 text-ink no-underline"
              >
                <TankImage
                  tank={tank}
                  readAt={tanks.dataUpdatedAt}
                  // Several may fail at once: they share one refetch.
                  refetch={() => void tanks.refetch({ cancelRefetch: false })}
                  className="mb-3 h-40 w-full rounded-md object-cover"
                />
                <span className="w-full font-heading text-lg font-semibold break-words underline underline-offset-4">
                  {tank.name}
                </span>
                <span>{formatVolume(tank.volumeLitres, user.volumeUnit)}</span>
                <span className="text-sm text-slate">
                  {tank.lastWaterChangeAt
                    ? `Last water change: ${formatDayAgo(tank.lastWaterChangeAt)}`
                    : "No water changes yet."}
                </span>
                <span className="text-sm text-slate">
                  {tank.lastWaterTestAt
                    ? `Last water test: ${formatDayAgo(tank.lastWaterTestAt)}`
                    : "No water tests yet."}
                </span>
              </Link>
              <Link
                to={`/tanks/${tank._id}/water-change`}
                aria-label={`Log water change for ${tank.name}`}
                className="mt-1 inline-flex min-h-11 items-center"
              >
                Log water change
              </Link>
              <Link
                to={`/tanks/${tank._id}/water-test`}
                aria-label={`Log water test for ${tank.name}`}
                className="ml-4 mt-1 inline-flex min-h-11 items-center"
              >
                Log water test
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
