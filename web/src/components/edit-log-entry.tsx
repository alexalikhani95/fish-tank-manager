import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Unavailable } from "./unavailable";
import { Title } from "./title";

/** Resolves one entry from its Tank's log, then opens its edit form. */
export function EditLogEntry<Entry extends { _id: string }>({
  tankId,
  entryId,
  query,
  label,
  children,
}: {
  tankId: string;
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
  if (log.isFetching) return <p role="status">Loading {label}s…</p>;
  if (log.isError)
    return (
      <Unavailable what={`the ${label}s`} retry={() => void log.refetch()} />
    );
  return (
    <section>
      <Title>{`${label[0].toUpperCase()}${label.slice(1)} unavailable`}</Title>
      <p>This {label} is no longer available.</p>
      <Link to={`/tanks/${tankId}`}>Back to Tank</Link>
    </section>
  );
}
