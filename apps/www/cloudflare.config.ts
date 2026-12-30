import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "nimbus-docs",
    compatibilityDate: "2026-05-29",
    compatibilityFlags: ["nodejs_compat"],
    assets: { notFoundHandling: "none" },
    previewUrls: false,
    observability: {
      enabled: false,
      headSamplingRate: 1,
      logs: { enabled: true, headSamplingRate: 1, persist: true, invocationLogs: true },
      traces: { enabled: false, persist: true, headSamplingRate: 1 },
    },
  },
});
