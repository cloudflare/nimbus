/**
 * The coordinate source for another site's API at render time: the operations
 * the build read for this site's MDX. Never fetches.
 */

import type { CoordinateSource } from "./coordinate-components.js";

const sources = new WeakMap<object, CoordinateSource>();

export async function remoteOperationSource(scope: string): Promise<CoordinateSource | undefined> {
  const { operations } = await import("virtual:nimbus/remote-operations");
  if (!Object.hasOwn(operations, scope)) return undefined;
  const byCoordinate = operations[scope]!;
  let source = sources.get(byCoordinate);
  if (!source) {
    source = {
      coordinates: new Set(Object.keys(byCoordinate)),
      async operation(coordinate) {
        return Object.hasOwn(byCoordinate, coordinate) ? byCoordinate[coordinate] : undefined;
      },
    };
    sources.set(byCoordinate, source);
  }
  return source;
}
