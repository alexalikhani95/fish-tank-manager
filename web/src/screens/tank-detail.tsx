import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useOutletContext, useParams } from "react-router";
import { tankQuery } from "../client";
import { ApiError, type User } from "../session";
import { formatDayAgo } from "../day";
import { WaterTestLog } from "./water-test-log";
import { formatVolume } from "../volume";
import { TankError } from "../components/tank-error";
import { TankPhoto } from "../components/tank-photo";
import { Title } from "../components/title";
import { WaterChangeLog } from "./water-change-log";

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
  const saved = state?.saved;
  const tank = useQuery(tankQuery(tankId));
  // Loaded data stays visible if a later refetch fails (e.g. offline), unless the
  // Tank has since been deleted.
  const gone = tank.error instanceof ApiError && tank.error.status === 404;
  if (!tank.data || gone) {
    if (tank.isPending) return <p role="status">Loading Tank…</p>;
    return <TankError error={tank.error!} retry={() => void tank.refetch()} />;
  }
  const last = tank.data.lastWaterChangeAt;
  return (
    <section>
      <Title>{tank.data.name}</Title>
      {saved && (
        <p role="status" className="mb-6 rounded-md bg-muted p-4">
          Water change saved.
        </p>
      )}
      {state?.waterTestSaved && (
        <p role="status" className="mb-6 rounded-md bg-muted p-4">
          Water test saved.
        </p>
      )}
      {state?.tankSaved && (
        <p role="status" className="mb-6 rounded-md bg-muted p-4">
          Tank saved.
        </p>
      )}
      <TankPhoto
        tank={tank.data}
        readAt={tank.dataUpdatedAt}
        refetch={() => void tank.refetch({ cancelRefetch: false })}
      />
      <dl className="mb-6 space-y-3">
        <div>
          <dt className="text-sm text-muted-foreground">Volume</dt>
          <dd className="m-0 text-lg">
            {formatVolume(tank.data.volumeLitres, user.volumeUnit)}
          </dd>
        </div>
        {tank.data.brand && (
          <div>
            <dt className="text-sm text-muted-foreground">Brand</dt>
            <dd className="m-0 text-lg break-words">{tank.data.brand}</dd>
          </div>
        )}
        {tank.data.model && (
          <div>
            <dt className="text-sm text-muted-foreground">Model</dt>
            <dd className="m-0 text-lg break-words">{tank.data.model}</dd>
          </div>
        )}
        {tank.data.fish.length > 0 && (
          <div>
            <dt className="text-sm text-muted-foreground">Fish</dt>
            {tank.data.fish.map(({ name, count }, index) => (
              <dd key={index} className="m-0 text-lg break-words">
                {name} × {count}
              </dd>
            ))}
          </div>
        )}
        {tank.data.plants.length > 0 && (
          <div>
            <dt className="text-sm text-muted-foreground">Plants</dt>
            {tank.data.plants.map(({ name }, index) => (
              <dd key={index} className="m-0 text-lg break-words">
                {name}
              </dd>
            ))}
          </div>
        )}
        <div>
          <dt className="text-sm text-muted-foreground">Last water change</dt>
          <dd className="m-0 text-lg">
            {last ? formatDayAgo(last) : "None yet"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Last water test</dt>
          <dd className="m-0 text-lg">
            {tank.data.lastWaterTestAt
              ? formatDayAgo(tank.data.lastWaterTestAt)
              : "None yet"}
          </dd>
        </div>
      </dl>
      <p className="mb-6">
        <Link
          to={`/tanks/${tankId}/edit`}
          className="inline-flex min-h-11 items-center"
        >
          Edit Tank
        </Link>
      </p>
      <p className="mb-6">
        <Link
          to={`/tanks/${tankId}/water-change`}
          className="inline-flex min-h-11 items-center"
        >
          Log water change
        </Link>
      </p>
      <p className="mb-6">
        <Link
          to={`/tanks/${tankId}/water-test`}
          className="inline-flex min-h-11 items-center"
        >
          Log water test
        </Link>
      </p>
      <h2 className="mb-2 text-xl font-semibold">Water changes</h2>
      <WaterChangeLog tankId={tankId} volumeLitres={tank.data.volumeLitres} />
      <h2 className="mt-8 mb-2 text-xl font-semibold">Water tests</h2>
      <WaterTestLog tankId={tankId} />
    </section>
  );
}
