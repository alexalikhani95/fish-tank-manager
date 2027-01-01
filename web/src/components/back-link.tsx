import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { useLocation, useParams } from "react-router";
import { tankQuery } from "../client";
import { isGone } from "../session";
import { IconLink } from "./icon-link";

/**
 * Goes to the screen's fixed parent, not back through the browser history. A
 * Tank's own forms go to that Tank, unless it is known to be gone.
 */
export function BackLink() {
  const { pathname } = useLocation();
  const { tankId = "" } = useParams();
  // Only reads what the screen itself fetched.
  const tank = useQuery({ ...tankQuery(tankId), enabled: false });
  const parent = `/tanks/${tankId}`;
  return tankId && pathname !== parent && !isGone(tank.error) ? (
    <IconLink to={parent} label="Back to Tank" icon={ChevronLeft} />
  ) : (
    <IconLink to="/" label="Back to Dashboard" icon={ChevronLeft} />
  );
}
