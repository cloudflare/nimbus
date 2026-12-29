import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { scanVersionFrontmatter } from "../src/_internal/scan-version-frontmatter.js";
import type { ResolvedVersions } from "../src/types.js";

test("a frontmatter slug is the entry id, as in Astro's glob loader", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-scan-versions-"));
  try {
    const write = (file: string, front: string) => {
      fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      fs.writeFileSync(path.join(root, file), `---\n${front}\n---\n`);
    };
    write("src/content/docs/guides/install.mdx", "title: Install");
    write("src/content/docs-v1/guides/setup.mdx", "title: Setup\nslug: guides/install");
    write("src/content/docs-v1/1.2.3/notes.mdx", 'title: Notes\nslug: "1.2.3/notes" # keeps the dots');
    write("src/content/docs-v1/empty.mdx", "title: Empty\nslug:\ndraft: false");

    const entries = await scanVersionFrontmatter({
      projectRoot: root,
      versions: { others: ["v1"] } as unknown as ResolvedVersions,
    });
    const ids = entries.map((entry) => `${entry.collection}:${entry.id}`).sort();
    assert.deepEqual(ids, ["docs-v1:1.2.3/notes", "docs-v1:empty", "docs-v1:guides/install", "docs:guides/install"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("without a slug, the entry id is the path slugified as Astro's glob loader does", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-scan-versions-"));
  try {
    for (const file of ["index.mdx", "1.2.3/x.mdx", "Guides/Getting Started.md", "guides/index.mdx"]) {
      const abs = path.join(root, "src/content/docs-v1", file);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, "---\ntitle: Page\n---\n");
    }
    const entries = await scanVersionFrontmatter({
      projectRoot: root,
      versions: { others: ["v1"] } as unknown as ResolvedVersions,
    });
    assert.deepEqual(entries.map((entry) => entry.id).sort(), ["123/x", "guides", "guides/getting-started", "index"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a previousSlug written as an index file path names the section's entry id", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-scan-versions-"));
  try {
    const abs = path.join(root, "src/content/docs/setup.mdx");
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, "---\ntitle: Setup\npreviousSlug: [guides/index, install]\n---\n");
    const entries = await scanVersionFrontmatter({
      projectRoot: root,
      versions: { others: [] } as unknown as ResolvedVersions,
    });
    assert.deepEqual(entries[0]?.previousSlug, ["guides", "install"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("version scans respect YAML comments on drafts and renamed pages", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nimbus-scan-versions-"));
  try {
    const docs = path.join(root, "src/content/docs");
    fs.mkdirSync(docs, { recursive: true });
    const write = (name: string, fields: string) =>
      fs.writeFileSync(path.join(docs, name), `---\ntitle: Page\n${fields}\n---\n`);

    write("draft.md", "draft: true # not published");
    write("configuration.mdx", "previousSlug: config # was /config in v1");
    write("guide.md", 'previousSlug: ["old,guide", setup/index] # earlier names');
    write("start.md", "previousSlug:\n  - install # v2\n  - setup # v1");

    const entries = await scanVersionFrontmatter({
      projectRoot: root,
      versions: {
        current: "v3",
        others: ["v2", "v1"],
        all: ["v3", "v2", "v1"],
        deprecated: [],
        hidden: [],
      },
    });
    assert.deepEqual(Object.fromEntries(entries.map((e) => [e.id, e.previousSlug])), {
      configuration: "config",
      guide: ["old,guide", "setup"],
      start: ["install", "setup"],
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
