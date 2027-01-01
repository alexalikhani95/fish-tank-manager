import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router";
import { session, useOnline } from "./client";
import { Button } from "./components/ui/button";
import { UpdatePrompt } from "./components/update-prompt";
import { AuthForm } from "./screens/auth-form";
import { Dashboard } from "./screens/dashboard";
import { LogWaterChangeRoute } from "./screens/log-water-change";
import { LogWaterTestRoute } from "./screens/log-water-test";
import { Settings } from "./screens/settings";
import { TankDetailRoute } from "./screens/tank-detail";
import { EditTankRoute, TankForm } from "./screens/tank-form";
import "./styles.css";

function App() {
  const me = useQuery(session.me);
  const online = useOnline();
  const location = useLocation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [location.pathname, me.status]);
  return (
    <main
      className={`mx-auto flex min-h-dvh w-full flex-col px-gutter pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] has-[[data-bottom-bar]]:pb-0 ${
        me.data && location.pathname === "/" ? "max-w-[60rem]" : "max-w-xl"
      }`}
    >
      {!online && (
        <p role="status" className="mb-4 rounded-md bg-white p-4">
          You’re offline. Connect before trying again.
        </p>
      )}
      {me.data && <UpdatePrompt />}
      {me.isPending ? (
        <p role="status">Checking your sign-in…</p>
      ) : me.isError && me.data === undefined ? (
        <section className="rounded-md bg-white p-4">
          <h1 ref={heading} tabIndex={-1} className="mb-3 text-2xl font-bold">
            Unable to connect
          </h1>
          <p className="mb-6">
            We couldn’t check your sign-in. Please try again when connected.
          </p>
          <Button
            onClick={() => void me.refetch()}
            disabled={!online || me.isFetching}
          >
            Try again
          </Button>
        </section>
      ) : (
        <Routes>
          <Route
            path="/login"
            element={
              me.data ? (
                <Navigate to="/" replace />
              ) : (
                <AuthForm key="login" signup={false} />
              )
            }
          />
          <Route
            path="/signup"
            element={
              me.data ? (
                <Navigate to="/" replace />
              ) : (
                <AuthForm key="signup" signup />
              )
            }
          />
          <Route
            element={
              me.data ? (
                // Another User gets fresh screens: nothing typed carries over.
                <Outlet key={me.data._id} context={me.data} />
              ) : (
                <Navigate to="/login" replace />
              )
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="tanks/new" element={<TankForm />} />
            <Route path="tanks/:tankId/edit" element={<EditTankRoute />} />
            <Route path="settings" element={<Settings />} />
            <Route
              path="tanks/:tankId/water-test"
              element={<LogWaterTestRoute />}
            />
            <Route path="tanks/:tankId" element={<TankDetailRoute />} />
            <Route
              path="tanks/:tankId/water-change"
              element={<LogWaterChangeRoute />}
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={session.client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
