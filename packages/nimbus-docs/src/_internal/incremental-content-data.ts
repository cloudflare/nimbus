/**
 * Leaves site-wide data modules out of Astro's incremental-build dependency
 * hashes. Every page route reaches these modules through the runtime, so
 * hashing them would rebuild every page when any page's data changes. A page's
 * `cacheKey` carries the part of them it shows instead: see `sharedDataDigest`
 * in `runtime.ts`, which must cover whatever is listed here.
 */

import { REMOTE_OPERATIONS_ID } from "./api/remote-operations-plugin.js";
import { HEADINGS_VIRTUAL_ID } from "./dev-invalidation.js";
import { COORDINATES_VIRTUAL_ID } from "./virtual-coordinates.js";

const MODULES = [HEADINGS_VIRTUAL_ID, COORDINATES_VIRTUAL_ID, REMOTE_OPERATIONS_ID];

export function incrementalContentDataPlugin() {
  return {
    name: "nimbus-docs:incremental-content-data",
    apply: "build" as const,
    transform: {
      filter: { id: new RegExp(`^\\0(?:${MODULES.join("|")})$`) },
      handler() {
        // The key Astro marks its own content modules with (`astro` >= 7.2).
        return { meta: { astroIncremental: { kind: "content-data" } } };
      },
    },
  };
}
