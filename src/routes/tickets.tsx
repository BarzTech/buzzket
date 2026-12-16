import { createFileRoute, Outlet } from "@tanstack/react-router";

// Parent of /tickets/ (My tickets) and /tickets/verify/$token. It only renders the child page,
// so a scanned ticket QR opens its verification page instead of My tickets.
export const Route = createFileRoute("/tickets")({
  component: Outlet,
});
