import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { useMatch, useParams } from "react-router";
import { tankQuery } from "../client";
import { isGone } from "../session";
import { IconLink } from "./icon-link";

/**
 * Goes to the screen's fixed parent, not back through the browser history. A
 * Tank's own forms go to that Tank, unless it is known to be gone.
 */
export function BackLink() {
  const onTank = useMatch("/tanks/:tankId");
  const { tankId = "" } = useParams();
  // Only reads what the screen itself fetched.
  const tank = useQuery({ ...tankQuery(tankId), enabled: false });
  return tankId && !onTank && !isGone(tank.error) ? (
    <IconLink to={`/tanks/${tankId}`} label="Back to Tank" icon={ChevronLeft} />
  ) : (
    <IconLink to="/" label="Back to Dashboard" icon={ChevronLeft} />
  );
}
