import type { AstroIntegration } from "astro";
import { installReviewHooks } from "../../src/_internal/review/server.ts";
import { reviewFileById, reviewState } from "../../src/_internal/review/state.ts";

export function reviewInBuild(): AstroIntegration {
  return {
    name: "test:review-in-build",
    hooks: {
      "astro:config:done": () => {
        installReviewHooks(true);
        reviewState().active = true;
      },
    },
  };
}

export function stopReview(): void {
  installReviewHooks(false);
}

export type ResolvedStamp =
  | { status: "ok"; file: string; start: number; end: number; source: string }
  | { status: "stale" | "unknown" };

export function resolveStamp(stamp: string): ResolvedStamp {
  const [id, rev, range] = stamp.split(".");
  const [start, end] = (range ?? "").split("-").map(Number) as [number, number];
  const file = reviewFileById(Number(id));
  if (!file || !Number.isInteger(start) || !Number.isInteger(end)) return { status: "unknown" };
  if (file.rev !== rev) return { status: "stale" };
  return { status: "ok", file: file.path, start, end, source: file.text.slice(start, end) };
}
