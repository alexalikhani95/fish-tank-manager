import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { BackLink } from "./back-link";
import { Loading } from "./loading";
import { Unavailable } from "./unavailable";
import { Title } from "./title";

/** Resolves one entry from its Tank's log, then opens its edit form. */
export function EditLogEntry<Entry extends { _id: string }>({
  entryId,
  query,
  label,
  children,
}: {
  entryId: string;
  query: {
    queryKey: string[];
    queryFn: (context: { signal: AbortSignal }) => Promise<Entry[]>;
  };
  label: string;
  children: (entry: Entry) => ReactNode;
}) {
  // Open the form only from a log fetched since this screen mounted: a cached one
  // may hold old values, or lack the entry. Once open, it stays open through later
  // failed refetches. isFetchedAfterMount alone is also true after a failed fetch.
  const log = useQuery({ ...query, refetchOnMount: "always" });
  const [opened, setOpened] = useState(false);
  if (!opened && log.isFetchedAfterMount && log.isSuccess) setOpened(true);
  const entry = log.data?.find((candidate) => candidate._id === entryId);
  if (opened && entry) return children(entry);
  if (log.isFetching) return <Loading>{`Loading ${label}s…`}</Loading>;
  if (log.isError)
    return (
      <div className="space-y-5">
        <BackLink />
        <Unavailable what={`the ${label}s`} retry={() => void log.refetch()} />
      </div>
    );
  return (
    <section>
      <Title>{`${label[0].toUpperCase()}${label.slice(1)} unavailable`}</Title>
      <p>This {label} is no longer available.</p>
    </section>
  );
}
