import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useOutletContext } from "react-router";
import { session, useOnline } from "../client";
import { ApiError, type User } from "../session";
import { Button } from "../components/ui/button";
import { Label } from "../components/ui/label";
import { Title } from "../components/title";

type Units = Pick<User, "volumeUnit" | "temperatureUnit">;

const fields = [
  {
    key: "volumeUnit",
    label: "Volume unit",
    options: [
      ["L", "Litres (L)"],
      ["usGal", "US gallons (US gal)"],
      ["ukGal", "UK gallons (UK gal)"],
    ],
  },
  {
    key: "temperatureUnit",
    label: "Temperature unit",
    options: [
      ["C", "Celsius (°C)"],
      ["F", "Fahrenheit (°F)"],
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
        className="space-y-5"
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
            className="rounded-md border border-destructive p-4 text-destructive"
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
            className="rounded-md bg-muted p-4"
          >
            Units saved.
          </p>
        )}
        {fields.map(({ key, label, options }) => (
          <div key={key} className="space-y-2">
            <Label htmlFor={key}>{label}</Label>
            <select
              id={key}
              value={units[key]}
              onChange={(event) => {
                setPicked({ ...picked, [key]: event.target.value });
                mutation.reset();
              }}
              disabled={mutation.isPending}
              className="min-h-12 w-full rounded-md border border-input bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-ring"
            >
              {options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </div>
        ))}
        <Button
          type="submit"
          disabled={!online || !changed || mutation.isPending}
          className="min-h-12 w-full"
        >
          {mutation.isPending ? "Saving…" : "Save units"}
        </Button>
      </form>
    </section>
  );
}
