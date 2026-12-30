/**
 * Package-manager command translator.
 *
 * Maps a logical command (`install`, `add`, `dlx`, etc.) plus optional
 * package name and flags to the appropriate command string for npm,
 * pnpm, yarn, and bun. Pure data + a string-builder — runs at build
 * time in Astro frontmatter, not in the browser.
 *
 * Consumed by the PackageManagers component, its Markdown output, and the
 * CLI's printed commands, so all three agree.
 */

export type Manager = "npm" | "yarn" | "pnpm" | "bun";

const COMMAND_TYPES = ["add", "create", "dlx", "exec", "install", "remove", "run"] as const;

export type CommandType = (typeof COMMAND_TYPES)[number];

export function isCommandType(value: string): value is CommandType {
  return (COMMAND_TYPES as readonly string[]).includes(value);
}

export interface CommandOptions {
  args?: string;
  dev?: boolean;
  comment?: string;
}

export interface GetTabsOptions extends CommandOptions {
  /**
   * Restrict to a subset of managers. Defaults to all known: npm, yarn,
   * pnpm, bun. Order in the array determines tab order.
   *
   *   getTabs("install", "astro", { managers: ["npm", "pnpm"] });
   */
  managers?: readonly Manager[];
}

const commands: Record<
  Manager,
  Partial<Record<CommandType, string>> & { dev: string }
> = {
  npm: {
    add: "npm install",
    create: "npm create",
    dlx: "npx",
    exec: "npx",
    install: "npm install",
    run: "npm run",
    remove: "npm uninstall",
    dev: "--save-dev",
  },
  yarn: {
    add: "yarn add",
    create: "yarn create",
    dlx: "yarn dlx",
    exec: "yarn",
    install: "yarn install",
    run: "yarn run",
    remove: "yarn remove",
    dev: "--dev",
  },
  pnpm: {
    add: "pnpm add",
    create: "pnpm create",
    dlx: "pnpm dlx",
    exec: "pnpm",
    install: "pnpm install",
    run: "pnpm run",
    remove: "pnpm remove",
    dev: "--save-dev",
  },
  bun: {
    add: "bun add",
    create: "bun create",
    dlx: "bunx",
    exec: "bunx",
    install: "bun install",
    run: "bun run",
    remove: "bun remove",
    dev: "--dev",
  },
};

export const MANAGERS: readonly Manager[] = ["npm", "yarn", "pnpm", "bun"];

/**
 * `pnpm <x>` and `yarn <x>` run an installed bin, never a package, so `exec`
 * names the bin a scoped package gets by default: `@cloudflare/nimbus-docs`
 * → `nimbus-docs`. `npx` and `bunx` take the package and prefer a local
 * install, and the scoped name keeps them from fetching an unrelated
 * unscoped package when it isn't installed.
 */
function binName(pkg: string): string {
  // String slicing, not a regex: CodeQL flags `/@[^\s]*$/` as polynomial.
  const name = pkg.startsWith("@") ? pkg.slice(pkg.indexOf("/") + 1) : pkg;
  const version = name.indexOf("@");
  return version > 0 ? name.slice(0, version) : name;
}

export function getCommand(
  mgr: Manager,
  type: CommandType,
  pkg?: string,
  { args, dev = false, comment }: CommandOptions = {},
): string | undefined {
  let cmd = commands[mgr][type];
  if (cmd === undefined) return undefined;
  if (comment) cmd = `# ${comment}\n${cmd}`;
  if (dev && type === "add") cmd += ` ${commands[mgr].dev}`;
  if (pkg) {
    const processedPkg =
      type === "create" && mgr === "yarn"
        ? pkg.replace(/@(?![^@]*\/)[^\s]*$/, "")
        : type === "exec" && (mgr === "pnpm" || mgr === "yarn")
          ? binName(pkg)
          : pkg;
    cmd += ` ${processedPkg}`;
  }
  if (args) {
    cmd += `${mgr === "npm" && !["dlx", "exec", "run"].includes(type) ? " --" : ""} ${args}`;
  }
  return cmd;
}

export function getTabs(
  type: CommandType,
  pkg?: string,
  options: GetTabsOptions = {},
): { mgr: Manager; cmd: string }[] {
  const { managers, ...commandOptions } = options;
  const list = managers ?? MANAGERS;
  return list
    .filter((mgr) => commands[mgr][type] !== undefined)
    .map((mgr) => ({
      mgr,
      cmd: getCommand(mgr, type, pkg, commandOptions)!,
    }));
}
