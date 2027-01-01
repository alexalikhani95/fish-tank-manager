import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Droplet, TestTube } from "lucide-react";
import { Link, useLocation, useOutletContext, useParams } from "react-router";
import { tankQuery } from "../client";
import { isGone, type User } from "../session";
import { fromTank } from "../show-tank";
import { formatVolume } from "../volume";
import { BottomBar } from "../components/bottom-bar";
import { DayAgo } from "../components/day-ago";
import { TankError } from "../components/tank-error";
import { TankPhoto } from "../components/tank-photo";
import { Loading } from "../components/loading";
import { Heading } from "../components/title";
import { buttonClass } from "../components/ui/button-class";
import { LatestWaterTest } from "./latest-water-test";
import { TankHistory } from "./tank-history";
import { WaterTestTrend } from "./water-test-trend";

const logLink = buttonClass(
  "primary",
  "min-h-12 flex-1 gap-1 px-1 whitespace-nowrap",
);

// No room beside the words on the narrowest phones.
const logIcon = "max-[22.5rem]:hidden";

export function TankDetailRoute() {
  const { tankId = "" } = useParams();
  // A fresh component per Tank: no state or data carries over between Tanks.
  return <TankDetail key={tankId} tankId={tankId} />;
}

function TankDetail({ tankId }: { tankId: string }) {
  const user = useOutletContext<User>();
  const state = useLocation().state as {
    saved?: boolean;
    waterTestSaved?: boolean;
    tankSaved?: boolean;
  } | null;
  const tank = useQuery(tankQuery(tankId));
  // Loaded data stays visible if a later refetch fails (e.g. offline), unless the
  // Tank has since been deleted.
  const gone = isGone(tank.error);
  if (!tank.data || gone) {
    if (tank.isPending) return <Loading>Loading Tank…</Loading>;
    return <TankError error={tank.error!} retry={() => void tank.refetch()} />;
  }
  const { name, volumeLitres, brand, model, fish, plants, lastWaterChangeAt } =
    tank.data;
  return (
    <section className="flex flex-1 flex-col first:-mt-4">
      <div className="pb-6">
        <TankPhoto
          tank={tank.data}
          readAt={tank.dataUpdatedAt}
          refetch={() => void tank.refetch({ cancelRefetch: false })}
        />
        {[
          state?.saved && "Water change saved.",
          state?.waterTestSaved && "Water test saved.",
          state?.tankSaved && "Tank saved.",
        ].map(
          (message) =>
            message && (
              <p
                key={message}
                role="status"
                className="mb-5 rounded-md bg-pale-blue p-4"
              >
                {message}
              </p>
            ),
        )}
        <Heading className="mb-3 text-3xl">{name}</Heading>
        <dl className="mb-6 grid grid-cols-2 gap-x-4 gap-y-3">
          {(
            [
              ["Volume", formatVolume(volumeLitres, user.volumeUnit)],
              [
                "Last water change",
                lastWaterChangeAt ? (
                  <DayAgo at={lastWaterChangeAt} />
                ) : (
                  "None yet"
                ),
              ],
              ["Brand", brand],
              ["Model", model],
            ] as [string, ReactNode][]
          ).map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt className="text-sm text-slate">{label}</dt>
                  <dd className="font-semibold break-words">{value}</dd>
                </div>
              ),
          )}
        </dl>
        <LatestWaterTest
          tankId={tankId}
          temperatureUnit={user.temperatureUnit}
        />
        {(fish.length > 0 || plants.length > 0) && (
          <dl className="mb-6 grid grid-cols-2 gap-4">
            {(
              [
                [
                  "Fish",
                  fish.map(({ name, count }) => `${name} ×\u00a0${count}`),
                ],
                ["Plants", plants.map(({ name }) => name)],
              ] as [string, string[]][]
            ).map(
              ([label, lines]) =>
                lines.length > 0 && (
                  <div key={label}>
                    <dt className="mb-1 font-heading text-xl font-semibold">
                      {label}
                    </dt>
                    {lines.map((line, index) => (
                      <dd key={index} className="break-words">
                        {line}
                      </dd>
                    ))}
                  </div>
                ),
            )}
          </dl>
        )}
        <WaterTestTrend
          tankId={tankId}
          temperatureUnit={user.temperatureUnit}
        />
        <TankHistory tankId={tankId} volumeLitres={volumeLitres} />
      </div>
      <BottomBar>
        <Link
          to={`/tanks/${tankId}/water-change`}
          state={fromTank}
          className={logLink}
        >
          <Droplet aria-hidden size={16} className={logIcon} />
          Log water change
        </Link>
        <Link
          to={`/tanks/${tankId}/water-test`}
          state={fromTank}
          className={logLink}
        >
          <TestTube aria-hidden size={16} className={logIcon} />
          Log water test
        </Link>
      </BottomBar>
    </section>
  );
}
