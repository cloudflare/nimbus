import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fromMarkdown } from "mdast-util-from-markdown";

import { copyMarkdownImages } from "../src/_internal/markdown-images-copy.js";
import { markdownImageSource, markdownImageType } from "../src/_internal/markdown-images-dev.js";
import { markdownImageHash, markdownImageRegistry, rewriteRelativeImages } from "../src/_internal/markdown-images.js";

test("dev finds a Markdown image's source by its URL, from the registry or by name", () => {
  const root = mkdtempSync(path.join(tmpdir(), "nimbus-md-img-"));
  mkdirSync(path.join(root, "src/assets"), { recursive: true });
  mkdirSync(path.join(root, ".nimbus/sources/local/abc/docs"), { recursive: true });
  writeFileSync(path.join(root, "src/assets/status.svg"), "<svg/>");
  writeFileSync(path.join(root, ".nimbus/sources/local/abc/docs/pixel.png"), "png");

  // Rendered in another process (workerd): found by name and hash.
  const status = `/_nimbus/md/${markdownImageHash("src/assets/status.svg")}/status.svg`;
  assert.equal(markdownImageSource(root, status), path.join(root, "src/assets/status.svg"));
  const pixel = `/docs/_nimbus/md/${markdownImageHash(".nimbus/sources/local/abc/docs/pixel.png")}/pixel.png`;
  assert.equal(markdownImageSource(root, pixel), path.join(root, ".nimbus/sources/local/abc/docs/pixel.png"));

  // Rendered in this process: the registry answers.
  markdownImageRegistry().set("_nimbus/md/zz/logo.svg", "src/assets/status.svg");
  assert.equal(markdownImageSource(root, "/_nimbus/md/zz/logo.svg"), path.join(root, "src/assets/status.svg"));
  markdownImageRegistry().clear();

  assert.equal(markdownImageSource(root, "/_nimbus/md/nope/status.svg"), undefined);
  // Only images: a known path's hash reaches nothing else in the project.
  writeFileSync(path.join(root, ".env"), "SECRET=1");
  writeFileSync(path.join(root, "src/notes.md"), "private");
  assert.equal(markdownImageSource(root, `/_nimbus/md/${markdownImageHash(".env")}/.env`), undefined);
  assert.equal(markdownImageSource(root, `/_nimbus/md/${markdownImageHash("src/notes.md")}/notes.md`), undefined);
  assert.equal(markdownImageSource(root, "/_nimbus/shiki.css"), undefined);
  assert.equal(markdownImageType("a/status.SVG"), "image/svg+xml");
  writeFileSync(path.join(root, "src/assets/Photo.PNG"), "png");
  assert.equal(
    markdownImageSource(root, `/_nimbus/md/${markdownImageHash("src/assets/Photo.PNG")}/Photo.PNG`),
    path.join(root, "src/assets/Photo.PNG"),
  );
});

test("published image URLs encode spaces and parentheses while file paths stay decoded", () => {
  const root = mkdtempSync(path.join(tmpdir(), "nimbus-md-img-"));
  try {
    const plot = "chart (1).png";
    const step = "step).png";
    const input = '![Plot](./chart%20(1).png "One") and ![Step][s]\n\n[s]: ./step%29.png';
    const plotUrl = `/docs/_nimbus/md/${markdownImageHash(plot)}/chart%20%281%29.png`;
    const stepUrl = `/docs/_nimbus/md/${markdownImageHash(step)}/step%29.png`;
    const out = rewriteRelativeImages(input, fromMarkdown(input), "guide.md", "/docs");
    assert.equal(out, `![Plot](${plotUrl} "One") and ![Step][s]\n\n[s]: ${stepUrl}`);

    const dist = path.join(root, "dist");
    const images = [[plotUrl, plot], [stepUrl, step]] as const;
    for (const [, name] of images) writeFileSync(path.join(root, name), name);
    assert.equal(copyMarkdownImages(dist, root), 2);
    for (const [url, name] of images) {
      const pathname = decodeURIComponent(url);
      assert.equal(readFileSync(path.join(dist, pathname.slice("/docs/".length)), "utf8"), name);
      assert.equal(markdownImageSource(root, pathname), path.join(root, name));
    }
  } finally {
    markdownImageRegistry().clear();
    rmSync(root, { recursive: true, force: true });
  }
});
