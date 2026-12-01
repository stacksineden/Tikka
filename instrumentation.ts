import type { Instrumentation } from "next";

// Server errors go to PostHog's error tracking (lib/analytics-server.ts), only when it's set up.
// The URL is cleaned there (no query strings, customer keys or tokens).
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY || process.env.NEXT_RUNTIME !== "nodejs") return;
  const { trackServerError } = await import("./lib/analytics-server");
  await trackServerError(err, request.path, `${context.routeType}:${context.routePath}`);
};
