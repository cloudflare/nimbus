/**
 * The error to throw when Astro fails to render a prose entry.
 *
 * An incremental build leaves unchanged MDX out of its bundle. When a page
 * asks for an entry that was left out, Astro throws an error with the code
 * `ASTRO_PRUNED_CONTENT_ENTRY`, catches it, and builds again with every entry.
 * It looks for that code on the error it catches, not on its `cause`, so that
 * error is returned as it is. Any other error is wrapped to name the entry.
 */
export function proseRenderError(
  entry: { collection: string; id: string },
  error: unknown,
): unknown {
  if (error instanceof Error && "code" in error && error.code === "ASTRO_PRUNED_CONTENT_ENTRY") return error;
  return new Error(`nimbus-docs: failed to render prose entry "${entry.collection}:${entry.id}".`, { cause: error });
}
