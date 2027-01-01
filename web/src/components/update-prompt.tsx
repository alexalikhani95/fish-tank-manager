import { useEffect, useState, useSyncExternalStore } from "react";
import { useMatch } from "react-router";
import { session } from "../client";
import type { PhotoUpload } from "../photo";
import { Button } from "./ui/button";

const cache = session.client.getQueryCache();
const subscribe = (changed: () => void) => cache.subscribe(changed);
/** A reload would lose a Tank draft, or a Photo not yet saved. */
const hasUnsaved = () =>
  cache.getAll().some(({ queryKey, state }) => {
    if (queryKey[0] === "tank-draft") return true;
    const upload = state.data as PhotoUpload | undefined;
    return queryKey[2] === "photo-upload" && !!(upload?.step || upload?.jpeg);
  });

/**
 * Offers a downloaded new version. Left alone, it starts once every window of
 * the app is closed. Shown only where no form is open and nothing is unsaved.
 */
export function UpdatePrompt() {
  const [waiting, setWaiting] = useState<ServiceWorker>();
  const unsaved = useSyncExternalStore(subscribe, hasUnsaved);
  const onDashboard = useMatch("/");
  const onTank = useMatch("/tanks/:tankId");

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return; // not over plain HTTP
    const stop = new AbortController();
    const { signal } = stop;
    void navigator.serviceWorker.ready.then((registration) => {
      if (signal.aborted) return;
      const look = () => setWaiting(registration.waiting ?? undefined);
      const follow = () =>
        registration.installing?.addEventListener("statechange", look, {
          signal,
        });
      look();
      follow();
      registration.addEventListener("updatefound", follow, { signal });
      // An app brought back from the background loads no page, so the browser
      // would not look for a new version by itself.
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.visibilityState === "visible")
            registration.update().catch(() => {}); // offline: next time
        },
        { signal },
      );
    });
    return () => stop.abort();
  }, []);

  const onForm = !onDashboard && (!onTank || onTank.params.tankId === "new");
  if (!waiting || unsaved || onForm) return null;
  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-md bg-white py-2 pr-2 pl-4"
    >
      New version ready
      <Button
        onClick={() => {
          // Only this window reloads: another may have a form half filled.
          const reload = () => window.location.reload();
          if (waiting.state !== "installed") return reload();
          waiting.addEventListener("statechange", reload, { once: true });
          waiting.postMessage({ type: "SKIP_WAITING" });
        }}
      >
        Update
      </Button>
    </div>
  );
}
