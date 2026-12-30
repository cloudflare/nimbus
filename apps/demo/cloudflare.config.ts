import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "nimbus-demo-weather",
    compatibilityDate: "2026-10-09",
    compatibilityFlags: ["nodejs_compat", "enable_request_signal"],
    assets: { notFoundHandling: "none" },
    previewUrls: false,
    domains: [{ hostname: "demo.nimbus-docs.com", production: true, previews: true }],
  },
});
