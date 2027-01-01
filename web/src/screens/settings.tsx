import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useOutletContext } from "react-router";
import { session, useOnline } from "../client";
import { ApiError, type User } from "../session";
import { Button } from "../components/ui/button";
import { Title } from "../components/title";

type Units = Pick<User, "volumeUnit" | "temperatureUnit">;

const fields = [
  {
    key: "volumeUnit",
    label: "Volume unit",
    options: [
      ["L", "Litres"],
      ["usGal", "US gallons"],
      ["ukGal", "UK gallons"],
    ],
  },
  {
    key: "temperatureUnit",
    label: "Temperature unit",
    options: [
      ["C", "°C"],
      ["F", "°F"],
    ],
  },
] as const;

export function Settings() {
  const user = useOutletContext<User>();
  const online = useOnline();
  // Only what was picked here; the rest follows the stored units.
  const [picked, setPicked] = useState<Partial<Units>>({});
  const units: Units = {
    volumeUnit: picked.volumeUnit ?? user.volumeUnit,
    temperatureUnit: picked.temperatureUnit ?? user.temperatureUnit,
  };
  // After an unconfirmed save the cached units may not be what is stored, so
  // any choice can be sent again.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const changed =
    unconfirmed ||
    units.volumeUnit !== user.volumeUnit ||
    units.temperatureUnit !== user.temperatureUnit;
  const logout = useMutation({ mutationFn: session.signOut });
  const feedback = useRef<HTMLParagraphElement>(null);
  // isPending renders too late to stop the second click of a double-click.
  const sending = useRef(false);
  const mutation = useMutation({
    mutationFn: () =>
      session.request<User>("me", {
        method: "PATCH",
        body: JSON.stringify(units),
      }),
    onSuccess: async (saved) => {
      // A recheck already in flight could put the old units back.
      await session.client.cancelQueries({ queryKey: session.me.queryKey });
      session.client.setQueryData(session.me.queryKey, saved);
      setPicked({});
      setUnconfirmed(false);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 400) return;
      setPicked(units);
      setUnconfirmed(true);
      void session.client.invalidateQueries({ queryKey: session.me.queryKey });
    },
  });
  useEffect(() => {
    if (mutation.isError || mutation.isSuccess) feedback.current?.focus();
  }, [mutation.isError, mutation.isSuccess]);
  const rejected =
    mutation.error instanceof ApiError && mutation.error.status === 400;
  return (
    <section>
      <Title>Settings</Title>
      <form
        className="space-y-5 rounded-md bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!online || !changed || sending.current) return;
          sending.current = true;
          mutation.mutate(undefined, {
            onSettled: () => {
              sending.current = false;
            },
          });
        }}
      >
        {mutation.isError && (
          <p
            ref={feedback}
            tabIndex={-1}
            role="alert"
            className="rounded-md border border-red p-4 text-red"
          >
            {rejected
              ? `Your units were not saved. ${mutation.error.message}`
              : "Your units were not confirmed as saved. They may or may not have changed. Save again to be sure."}
          </p>
        )}
        {mutation.isSuccess && (
          <p
            ref={feedback}
            tabIndex={-1}
            role="status"
            className="rounded-md bg-pale-blue p-4"
          >
            Units saved.
          </p>
        )}
        {fields.map(({ key, label, options }) => (
          <fieldset key={key} disabled={mutation.isPending}>
            <legend className="mb-2 text-sm font-semibold">{label}</legend>
            <div className="flex rounded-md bg-mist p-1">
              {options.map(([value, text]) => (
                <label
                  key={value}
                  className="relative grid min-h-11 flex-1 place-items-center px-1 text-center text-sm font-medium has-checked:font-semibold"
                >
                  {/* The radio itself is the segment, behind its text. */}
                  <input
                    type="radio"
                    name={key}
                    value={value}
                    checked={units[key] === value}
                    onChange={() => {
                      setPicked({ ...picked, [key]: value });
                      mutation.reset();
                    }}
                    className="absolute inset-0 appearance-none rounded-md checked:border checked:border-pebble checked:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-blue"
                  />
                  <span className="pointer-events-none relative">{text}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <Button
          type="submit"
          disabled={!online || !changed || mutation.isPending}
          className="min-h-12 w-full"
        >
          {mutation.isPending ? "Saving…" : "Save units"}
        </Button>
      </form>
      <div className="mt-5 space-y-4 rounded-md bg-white p-4">
        <div>
          <h2 className="font-sans text-sm font-semibold">Signed in as</h2>
          <p className="break-words">{user.email}</p>
        </div>
        {logout.isError && (
          <p role="alert" className="text-red">
            Sign-out was not confirmed. Please reconnect and try again.
          </p>
        )}
        <Button
          variant="secondary"
          onClick={() => logout.mutate()}
          disabled={!online || logout.isPending}
          className="min-h-12 w-full"
        >
          {logout.isPending ? "Signing out…" : "Sign out"}
        </Button>
      </div>
    </section>
  );
}
