import type { Node as PMNode } from "prosemirror-model";
import { NodeSelection, Selection } from "prosemirror-state";

export function awayFromInert(doc: PMNode, from: number, to: number, forward: boolean, inert: (node: PMNode) => boolean): Selection | null {
  const text =
    Selection.findFrom(doc.resolve(forward ? to : from), forward ? 1 : -1, true) ??
    Selection.findFrom(doc.resolve(forward ? from : to), forward ? -1 : 1, true);
  if (text) return text;
  for (const dir of forward ? [1, -1] : [-1, 1]) {
    let $pos = doc.resolve(dir > 0 ? to : from);
    for (let found = Selection.findFrom($pos, dir); found; found = Selection.findFrom($pos, dir)) {
      if (!(found instanceof NodeSelection && inert(found.node))) return found;
      $pos = doc.resolve(dir > 0 ? found.to : found.from);
    }
  }
  return null;
}
