import { createFileRoute, redirect } from "@tanstack/react-router";

// Pricing now lives on the organiser page; keep old links working.
export const Route = createFileRoute("/pricing")({
  beforeLoad: () => {
    throw redirect({ to: "/sell-tickets", hash: "pricing", statusCode: 301 });
  },
});
