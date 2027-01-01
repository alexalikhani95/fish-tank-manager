import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Droplet,
  Plus,
  Settings2 as SettingsIcon,
  TestTube,
} from "lucide-react";
import { Link, useLocation, useOutletContext } from "react-router";
import { refreshTanks, session, type Tank } from "../client";
import type { User } from "../session";
import { formatDayAgo } from "../day";
import { formatVolume } from "../volume";
import { IconLink } from "../components/icon-link";
import { TankImage } from "../components/tank-photo";
import { TankScene } from "../components/tank-scene";
import { Title } from "../components/title";
import { buttonClass } from "../components/ui/button-class";
import { Unavailable } from "../components/unavailable";

const picture = "aspect-video w-full rounded-t-2xl object-cover";
const logLink = buttonClass(
  "secondary",
  "min-h-12 gap-1 px-1 whitespace-nowrap",
);

/** In a narrow column this wraps before "(12 days ago)", never inside it. */
function DayAgo({ at }: { at: string }) {
  const [day, ago] = formatDayAgo(at).split(/ (?=\()/);
  return (
    <>
      {day} <span className="whitespace-nowrap">{ago}</span>
    </>
  );
}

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
      {tanks.isPending ? (
        <p role="status" className="rounded-md bg-white p-4">
          Loading your Tanks…
        </p>
      ) : tanks.isError && !tanks.data ? (
        <Unavailable what="your Tanks" retry={() => void tanks.refetch()} />
      ) : shown.length === 0 ? (
        <div className="rounded-md bg-white p-4">
          <p className="font-heading text-lg font-semibold">No Tanks yet</p>
          <p className="text-slate">Add your first Tank to start its log.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
          {shown.map((tank) => (
            <li
              key={tank._id}
              className="flex min-w-0 flex-col rounded-2xl bg-white"
            >
              <Link
                to={`/tanks/${tank._id}`}
                className="flex flex-1 flex-col items-stretch rounded-2xl text-ink no-underline focus-visible:outline-offset-2"
              >
                <TankImage
                  tank={tank}
                  readAt={tanks.dataUpdatedAt}
                  // Several may fail at once: they share one refetch.
                  refetch={() => void tanks.refetch({ cancelRefetch: false })}
                  className={picture}
                  fallback={<TankScene className={picture} />}
                />
                <span className="flex items-baseline gap-3 px-3.5 pt-3.5">
                  <span className="min-w-0 flex-1 font-heading text-xl font-semibold break-words">
                    {tank.name}
                  </span>
                  <span className="max-w-1/2 shrink-0 text-sm break-words text-slate">
                    {formatVolume(tank.volumeLitres, user.volumeUnit)}
                  </span>
                </span>
                <span className="grid grid-cols-2 gap-2 px-3.5 pt-3.5 pb-1.5">
                  {[
                    ["Last water change", tank.lastWaterChangeAt],
                    ["Last water test", tank.lastWaterTestAt],
                  ].map(([label, at]) => (
                    <span key={label} className="block">
                      <span className="block text-sm text-slate">{label}</span>
                      <span className="block font-semibold">
                        {at ? <DayAgo at={at} /> : "None yet"}
                      </span>
                    </span>
                  ))}
                </span>
              </Link>
              <div className="grid grid-cols-2 gap-2 px-3.5 pt-2 pb-3.5">
                <Link
                  to={`/tanks/${tank._id}/water-change`}
                  aria-label={`Log water change for ${tank.name}`}
                  className={logLink}
                >
                  <Droplet aria-hidden size={16} />
                  Water change
                </Link>
                <Link
                  to={`/tanks/${tank._id}/water-test`}
                  aria-label={`Log water test for ${tank.name}`}
                  className={logLink}
                >
                  <TestTube aria-hidden size={16} />
                  Water test
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Link
        to="/tanks/new"
        className={buttonClass(
          "secondary",
          "mt-4 min-h-12 w-full gap-2 bg-white text-ink sm:w-auto",
        )}
      >
        <Plus aria-hidden size={18} />
        Add Tank
      </Link>
    </section>
  );
}
