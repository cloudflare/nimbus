// Keeps `ApiExtensions` declared in dist/types.d.ts, where sites augment it (see test/api-extensions.test.ts).
import "./types.js";

export { nimbus as default } from "./integration.js";
export type {
  NimbusIntegrationOptions,
  NimbusMdxOptions,
} from "./integration.js";
export * from "./runtime.js";
