import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "astro";
import { JSDOM } from "jsdom";
import nimbus from "../src/index.ts";
import { BUNDLED_INDEX } from "../src/cli/_registry.generated.ts";
import { configureReview } from "../src/_internal/review/state.ts";
import { runningNimbusVersion } from "../src/_internal/upgrades.ts";
import { resolveStamp, reviewInBuild, stopReview } from "./fixtures/review.ts";
import { componentName, REVIEW_COVERAGE } from "./fixtures/review-coverage.ts";
import { TEST_TMP } from "./fixtures/temp-root.js";

const kebab = (name: string) => name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();

after(() => {
  stopReview();
});

test("review mode classifies every registry component and every starter MDX global", () => {
  const registry = Object.values(BUNDLED_INDEX.items)
    .filter((item) => item.type === "registry:ui")
    .map((item) => item.name);
  const components = readFileSync(path.resolve(import.meta.dirname, "../../nimbus-starter-source/src/components.ts"), "utf8");
  const globals = /export const components = \{([\s\S]*?)\};/.exec(components)![1]!
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => (name === "Step" ? "steps" : name === "TabItem" ? "tabs" : kebab(name)));
  const missing = [...new Set([...registry, ...globals])].filter((name) => !(name in REVIEW_COVERAGE));
  assert.deepEqual(missing, [], `classify these for review mode: ${missing.join(", ")}`);
});

for (const optimize of [true, false]) {
  test(`every component's Markdown children are stamped, and nothing else (MDX optimize ${optimize})`, async () => {
    const project = realpathSync(mkdtempSync(path.join(TEST_TMP, "nimbus-review-rows-")));
    try {
      const rows = Object.entries(REVIEW_COVERAGE).filter(([, route]) => route !== "not used in page content");
      const blocks = rows.map(([slug, route]) => {
        const name = componentName(slug);
        return route === "kept whole" ? `<${name} label="${slug}" />` : `<${name} label="${slug}">\n\nInside ${slug}.\n\n</${name}>`;
      });
      const imports = rows.map(([slug]) => `import ${componentName(slug)} from "../components/${componentName(slug)}.astro";`);
      const original = `---\ntitle: Coverage\n---\n\n${imports.join("\n")}\n\n${blocks.join("\n\n")}\n`;
      mkdirSync(path.join(project, "src/pages"), { recursive: true });
      mkdirSync(path.join(project, "src/components"), { recursive: true });
      for (const [slug] of rows)
        writeFileSync(path.join(project, `src/components/${componentName(slug)}.astro`), '<div class="stand-in"><slot /></div>');
      writeFileSync(path.join(project, "src/pages/coverage.mdx"), original);
      writeFileSync(path.join(project, "nimbus.json"), `${JSON.stringify({ lastReviewedNimbusVersion: runningNimbusVersion() })}\n`);
      symlinkSync(path.resolve(import.meta.dirname, "../node_modules"), path.join(project, "node_modules"), "dir");
      const pages = path.join(project, "src/pages");
      configureReview(project, (file) => file.startsWith(pages + path.sep));
      await build({
        root: pathToFileURL(`${project}/`),
        outDir: "./dist",
        cacheDir: path.join(project, ".astro"),
        build: { server: path.join(project, ".server"), format: "file" },
        vite: { cacheDir: path.join(project, ".vite") },
        logLevel: "silent",
        integrations: [
          nimbus(
            { site: "https://example.test", title: "Rows", description: "Fixture", locale: "en", search: false },
            { admonitions: false, validateMdx: false, sitemap: false, mdx: { optimize } },
          ),
          reviewInBuild(),
        ],
      });
      const document = new JSDOM(readFileSync(path.join(project, "dist/coverage.html"), "utf8")).window.document;
      const stamped = [...document.querySelectorAll("[data-nbr]")];
      const sources = stamped.map((element) => resolveStamp(element.getAttribute("data-nbr")!));
      assert.ok(sources.every((result) => result.status === "ok"));
      assert.ok(!sources.some((result) => result.status === "ok" && result.source.includes("<")), "no component tag is stamped");

      rows.forEach(([slug, route]) => {
        if (route === "kept whole") return;
        const child = `Inside ${slug}.`;
        const element = stamped.find((candidate) => candidate.tagName === "P" && candidate.textContent === child);
        assert.ok(element, `${slug}: its Markdown child is stamped`);
        const result = resolveStamp(element.getAttribute("data-nbr")!);
        assert.deepEqual(result.status === "ok" ? [result.source, result.start] : result.status, [child, original.indexOf(child)], slug);
      });
    } finally {
      stopReview();
      rmSync(project, { recursive: true, force: true });
    }
  });
}
