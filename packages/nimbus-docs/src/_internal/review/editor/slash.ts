import type { Transaction } from "prosemirror-state";
import { schema } from "./schema.js";

const N = schema.nodes;

export function clearSlash(tr: Transaction, from: number, to: number): { at: number; removed: boolean } {
  tr.delete(from, to);
  const { $from } = tr.selection;
  const removed = $from.parent.type === N.paragraph && !$from.parent.content.size && $from.depth >= 2 && $from.node(-1).type === N.list_item && $from.node(-1).childCount === 1;
  if (removed) {
    if ($from.node(-2).childCount === 1) tr.delete($from.before(-2), $from.after(-2));
    else tr.delete($from.before(-1), $from.after(-1));
  }
  return { at: tr.mapping.map(from), removed };
}
