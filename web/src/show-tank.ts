import { useCallback, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * The `state` of every link from a Tank to one of its forms: that Tank is the
 * history entry just below. The browser keeps it through a reload.
 */
export const fromTank = { fromTank: true };

/** Tells whether the calling screen is still shown, for work that ends later. */
export function useOnScreen() {
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  return useCallback(() => onScreen.current, []);
}

/**
 * Shows a Tank in place of the form just saved, so that Back does not reopen the
 * form. Does nothing once the User has left the form.
 */
export function useShowTank() {
  const navigate = useNavigate();
  const onScreen = useOnScreen();
  const opener = useLocation().state as Partial<typeof fromTank> | null;
  const openedFromTank = !!opener?.fromTank;
  return useCallback(
    (tankId: string, state?: object) => {
      if (!onScreen()) return;
      const show = () =>
        void navigate(`/tanks/${tankId}`, { replace: true, state });
      if (!openedFromTank) return show();
      // Replacing the form would leave the Tank there twice. Return to its own
      // entry instead, then replace that one, to give it the message.
      const arrive = () => {
        // A Back pressed meanwhile can join ours and land further down.
        if (location.pathname !== `/tanks/${tankId}`) return;
        show();
        // The browser now scrolls to where the User left the Tank, which can be
        // past the message: undo that before it is painted.
        requestAnimationFrame(() => scrollTo(0, 0));
      };
      window.addEventListener("popstate", arrive, { once: true });
      void navigate(-1);
    },
    [navigate, onScreen, openedFromTank],
  );
}
