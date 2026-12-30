// Import before anything that loads Vite, which keeps its own reference to
// `fs.readdir`. Listing a dev site's root takes 300 ms longer, so Vite's scan
// reaches the site's folders after Astro has added its own watches.
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";

const isSiteRoot = (dir: unknown) => path.basename(String(dir)).startsWith("nimbus-dev-site-");
const readdir = fs.readdir as (...args: unknown[]) => void;
fs.readdir = ((...args: unknown[]) => {
  if (isSiteRoot(args[0])) setTimeout(() => readdir(...args), 300);
  else readdir(...args);
}) as typeof fs.readdir;
syncBuiltinESMExports();
