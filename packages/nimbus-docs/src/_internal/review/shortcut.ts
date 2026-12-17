export const DEFAULT_REVIEW_SHORTCUT = "Mod+Shift+E";

export interface ReviewShortcut {
  mod: boolean;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  code: string;
  key: string;
}

const MODIFIERS: Record<string, "mod" | "meta" | "ctrl" | "alt" | "shift"> = {
  mod: "mod",
  cmd: "meta",
  command: "meta",
  meta: "meta",
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  shift: "shift",
};

export function parseReviewShortcut(value: string): ReviewShortcut | string {
  const parts = value.split("+").map((part) => part.trim());
  const key = parts.pop() ?? "";
  const shortcut: ReviewShortcut = { mod: false, meta: false, ctrl: false, alt: false, shift: false, code: "", key: "" };
  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (!modifier) return `"${part}" isn't a modifier. Use Mod, Cmd, Ctrl, Alt or Shift.`;
    if (shortcut[modifier]) return `"${part}" appears twice.`;
    shortcut[modifier] = true;
  }
  if (/^[a-z]$/i.test(key)) [shortcut.code, shortcut.key] = [`Key${key.toUpperCase()}`, key.toUpperCase()];
  else if (/^[0-9]$/.test(key)) [shortcut.code, shortcut.key] = [`Digit${key}`, key];
  else if (/^f([1-9]|1[0-2])$/i.test(key)) [shortcut.code, shortcut.key] = [key.toUpperCase(), key.toUpperCase()];
  else return `"${key}" isn't a key review mode can use. End with a letter, a digit or F1–F12.`;
  if (!shortcut.mod && !shortcut.meta && !shortcut.ctrl && !/^F/.test(shortcut.code))
    return "Add Mod, Cmd or Ctrl, so typing never toggles review mode. On macOS, Alt (Option) with a letter or digit types a character.";
  return shortcut;
}
