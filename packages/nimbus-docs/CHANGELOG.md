# @cloudflare/nimbus-docs

## 0.21.2

### Patch Changes

- [#487](https://github.com/cloudflare/nimbus/pull/487) [`f22125d`](https://github.com/cloudflare/nimbus/commit/f22125d9ec2b09fdf7ca8a93241ceb06cfdd37cf) Thanks [@sansynx](https://github.com/sansynx)! - Keep edits saved while `lint --fix` or `check --fix` is linting a file and preserve its permissions when writing fixes. If a write fails, report the remaining findings without counting those fixes as applied.

- [#481](https://github.com/cloudflare/nimbus/pull/481) [`dc82bc3`](https://github.com/cloudflare/nimbus/commit/dc82bc39948a95489373b101aef2a497e0c2cca2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Docs pages and API pages with a table of contents no longer jump sideways while they load on wide screens.

- [#482](https://github.com/cloudflare/nimbus/pull/482) [`edb3a2c`](https://github.com/cloudflare/nimbus/commit/edb3a2c7de749146df870b50be3f500bec26a71e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Saved API code highlights keep the code builds use most. A build that reuses a highlight marks it recent, so the 64 MiB limit drops unused code first.
  - Saved API code highlights hold only the length and colour of each piece of code, not HTML, so a shared highlights file can't put other markup or styles on a page. The file is about five times smaller.
  - A saved highlights file that is damaged, over 64 MiB, or from a different Nimbus version or dependencies now says why it's ignored.

- [#491](https://github.com/cloudflare/nimbus/pull/491) [`b053896`](https://github.com/cloudflare/nimbus/commit/b05389621b1514d4e960442687487230426ec652) Thanks [@sansynx](https://github.com/sansynx)! - - Version links, canonical URLs and redirects now respect YAML comments on `previousSlug` and `draft`, so renamed pages stay connected and links to unpublished drafts are omitted.

- [#500](https://github.com/cloudflare/nimbus/pull/500) [`bb799e5`](https://github.com/cloudflare/nimbus/commit/bb799e5f569faf7457e173d0f41903c0fb6252e2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro dev` on Linux no longer sometimes misses the restart after a collection's route file moves, or an agent route file is added or removed.

## 0.21.1

### Patch Changes

- [#477](https://github.com/cloudflare/nimbus/pull/477) [`3a18afb`](https://github.com/cloudflare/nimbus/commit/3a18afbbd44df220a5973ab498db6ee2d91526a7) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `ApiExample` shows the request and response as the page's own code blocks. A response over 20 lines shows its first 10 and opens in place.

- [#476](https://github.com/cloudflare/nimbus/pull/476) [`836280e`](https://github.com/cloudflare/nimbus/commit/836280ec8f353327a3f195473cbc46e1f23ffead) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `ApiFields`, `ApiExample` and `ApiOperations` show operations from an API another Nimbus site publishes, the one `apiReferences` cites.
  - API references publish the data their operation pages render from, so other sites can show them. `publishPages: false` keeps it unpublished.

- [#474](https://github.com/cloudflare/nimbus/pull/474) [`2bcc963`](https://github.com/cloudflare/nimbus/commit/2bcc963cb8cde8f343b98327f73dbc5838546ba1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages and their Markdown list the headers each response declares, under that response. Cite one with `api.ref:<collection>:<operationId>.response.<status>.header.<name>`, or show them all with `<ApiFields coordinate="<collection>:<operationId>.response.<status>.header" />`.
  - `ApiFields` fails the build when its coordinate names both a list and a field, such as a body field named `header`, and says how to show the field.
  - A parameter or header declared with `content` instead of `schema` shows that content's type and fields, not `unknown`.

## 0.21.0

### Minor Changes

- [#463](https://github.com/cloudflare/nimbus/pull/463) [`516fe1a`](https://github.com/cloudflare/nimbus/commit/516fe1aeabac917c04edd9230d2d95839db58268) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New `api-example`, `api-fields` and `api-operations` components show an operation's request and response, its fields, or a list of operations in a guide, by coordinate. Install them with `nimbus-docs add`.
  - A page's Markdown renders them as code blocks, tables and links.
  - An unknown coordinate, field or sample name fails the build.

- [#464](https://github.com/cloudflare/nimbus/pull/464) [`761f492`](https://github.com/cloudflare/nimbus/commit/761f49277d0c8e6343d338594d11e234a63ed015) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New Cloudflare sites build and deploy with the local Cloudflare CLI (`cf`). Use Node 24.22.0 or a newer 24.x patch. Existing Wrangler sites can keep their setup or follow the [migration guide](https://nimbus-docs.com/deploy/cloudflare/#move-from-wrangler-to-cf) when ready.

- [#329](https://github.com/cloudflare/nimbus/pull/329) [`8bf3b4d`](https://github.com/cloudflare/nimbus/commit/8bf3b4db9dc8ee3a78dab3258a04e510d9b5e366) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `/nimbus-api/coordinates.json` is now a small index, with one file per API version beside it. Publishers and the sites that cite them upgrade together.
  - A site that cites another API reads only the versions it cites: the default, plus `apiReferences[].versions`.
  - Builds resolve citations from each version's file directly, so an API with many coordinates no longer adds a large lookup table to the build.

- [#329](https://github.com/cloudflare/nimbus/pull/329) [`8bf3b4d`](https://github.com/cloudflare/nimbus/commit/8bf3b4db9dc8ee3a78dab3258a04e510d9b5e366) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Nimbus serves `/nimbus-api/coordinates.json` itself, so new sites have no `src/pages/nimbus-api/coordinates.json.ts`. An existing site's file keeps serving the path and wins; `nimbus-docs check` says when it's the starter's unchanged copy, which can be deleted.

- [#447](https://github.com/cloudflare/nimbus/pull/447) [`bb1c445`](https://github.com/cloudflare/nimbus/commit/bb1c445cab2d7d443f0a9025ccb69c1a06fb427d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Review mode: in `astro dev`, press ⇧⌘E (Ctrl+Shift+E on Windows and Linux) to edit a docs page where it renders, and Nimbus writes the change into its `.md` or `.mdx` source.
  - `review.shortcut` changes the keys, and `review: { enabled: false }` removes review mode.
  - Components on a page that client-side navigation or a re-render removes are released.
  - The tabs underline follows its label when the label changes size.

### Patch Changes

- [#473](https://github.com/cloudflare/nimbus/pull/473) [`acd01a5`](https://github.com/cloudflare/nimbus/commit/acd01a5490f4fba0fd58190b4ea2c6f2c0167341) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Only sites with an API or `apiReferences` are asked to review the API coordinates change. Other sites upgrade and build without running `migrate`.

- [#446](https://github.com/cloudflare/nimbus/pull/446) [`d56a280`](https://github.com/cloudflare/nimbus/commit/d56a2801d4718ba2ec35aca840ab7c5bfd2c125d) Thanks [@wking-io](https://github.com/wking-io)! - Build the Pagefind search index when a site installs cross-spawn 8, which
  exports named functions only. Nimbus now depends on cross-spawn 8, which fixes
  a Windows command-injection advisory.

- [#441](https://github.com/cloudflare/nimbus/pull/441) [`e641ab1`](https://github.com/cloudflare/nimbus/commit/e641ab132c7d8ceb6d40b3cb60e80b85cdd177c6) Thanks [@ematipico](https://github.com/ematipico)! - - An API field list's `{ 3 properties }` toggles open and close as soon as the page shows, before its JavaScript loads, and without it.
  - Screen readers name each toggle after its field or union option, as in "settings, 3 properties", rather than "3 properties" alone. They reach it after the field's description, and so does Tab.
  - Safari's Tab key reaches the toggles.
  - In browsers without CSS `anchor-scope` (Chrome before 131, Firefox before 147, Safari before 26), a toggle sits under its field's description instead of at the end of the signature line.

- [#467](https://github.com/cloudflare/nimbus/pull/467) [`319ff60`](https://github.com/cloudflare/nimbus/commit/319ff60d526dd4a89f0df9fe76530993198c6720) Thanks [@benbalter](https://github.com/benbalter)! - - The API home search shows each result's sidebar section above its title, so pages that share a title read differently. `NavListRow` gains `ancestors`, the labels of the row's sidebar ancestors.

- [#453](https://github.com/cloudflare/nimbus/pull/453) [`49a001e`](https://github.com/cloudflare/nimbus/commit/49a001e1c8634654111fc2c17ad70bfbf2779d74) Thanks [@yushuosun](https://github.com/yushuosun)! - Declare UTF-8 for prerendered agent source MDX endpoints in generated _headers without overriding site-owner policies.

- [#471](https://github.com/cloudflare/nimbus/pull/471) [`cf63377`](https://github.com/cloudflare/nimbus/commit/cf63377141f0f50df81a29d2fef0509440ffca30) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `PackageManagers`, its Markdown output and the CLI's update hint spell commands in full: `npm install` instead of `npm i`, and `--save-dev` (npm, pnpm) or `--dev` (yarn, bun) instead of `-D` and `-d`.

- [#439](https://github.com/cloudflare/nimbus/pull/439) [`61c184c`](https://github.com/cloudflare/nimbus/commit/61c184cb31bf51d2edb5234fdfc9d9504f1f304f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - On server output, a prerendered 404 page builds without Astro's `Astro.request.headers` warning.

- [#451](https://github.com/cloudflare/nimbus/pull/451) [`d419503`](https://github.com/cloudflare/nimbus/commit/d419503c721058fb5a539b5a9c51505cd241815d) Thanks [@yushuosun](https://github.com/yushuosun)! - Preserve unrelated URL fragments when changing a query-backed choice such as the code sample language.

- [#467](https://github.com/cloudflare/nimbus/pull/467) [`319ff60`](https://github.com/cloudflare/nimbus/commit/319ff60d526dd4a89f0df9fe76530993198c6720) Thanks [@benbalter](https://github.com/benbalter)! - - The API home search and the on-demand sidebar filter rank their matches: an exact title first, then titles that start with the query, then titles holding every word, then pages where some words match only the method or path.

- [#438](https://github.com/cloudflare/nimbus/pull/438) [`15bbbb3`](https://github.com/cloudflare/nimbus/commit/15bbbb3c56c488f2e3e4c477e1cc09158d91b1f4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages carry each security scheme's `x-displayName` and `description`. Markdown names a scheme by its display name with its key beside it, and prints its description as its own block, so its links, lists and code keep working.
  - A parameter whose schema is marked `deprecated` shows as deprecated, and Try it's request plan carries the same flag: a `content` schema counts. The parameter's own `deprecated: false` still wins. A parameter or field is deprecated when any `allOf` branch marks it so.
  - An image in a description whose source the sanitizer drops (such as `cid:`) shows as its alt text, or as the HTML that was written when it has none, instead of an empty image. An image after a `<source srcset>` in a `<picture>` stays an image.

- [#440](https://github.com/cloudflare/nimbus/pull/440) [`5939ce4`](https://github.com/cloudflare/nimbus/commit/5939ce4157356907aac5708b0b05abf28212028f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An inline scalar union option's description renders as Markdown, like a field's, instead of showing its backticks and links as text.

- [#448](https://github.com/cloudflare/nimbus/pull/448) [`622eedd`](https://github.com/cloudflare/nimbus/commit/622eeddaf5573ee74ec18c8cbcabcc3ff4aad121) Thanks [@yushuosun](https://github.com/yushuosun)! - Show the usual unknown-command message instead of a TypeError for unknown commands such as `toString`.

## 0.20.2

### Patch Changes

- [#436](https://github.com/cloudflare/nimbus/pull/436) [`e6b2674`](https://github.com/cloudflare/nimbus/commit/e6b26741978e851b940c5fb9d301897c56c36977) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages and their Markdown show a parameter or property with a dot in its name, like `name.exact`, by its whole name.

## 0.20.1

### Patch Changes

- [#427](https://github.com/cloudflare/nimbus/pull/427) [`5061818`](https://github.com/cloudflare/nimbus/commit/5061818d29e2b01bd4030581eb46e1a67a248526) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An API page's Markdown version keeps every blank line in its code samples, and the spaces around inline code such as a `pattern`.

- [#416](https://github.com/cloudflare/nimbus/pull/416) [`1fb1281`](https://github.com/cloudflare/nimbus/commit/1fb1281f685c3c7d74ab4afff88533b87850bfef) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Operations can set their URL, and tags their section segment, with `x-nimbus-route` in the spec.
  - `publishCoordinates: false` leaves an API out of `/nimbus-api/coordinates.json`.
  - Pages no longer bundle `routes.operations`, `routes.tagSegments` or `stripPathPrefixes`.
  - APIs with `bundle: false` no longer need `apiCollection()` or `src/live.config.ts`.
  - `nimbus-docs migrate` shows API upgrade reviews only to sites that have an API.

- [#424](https://github.com/cloudflare/nimbus/pull/424) [`f7649b8`](https://github.com/cloudflare/nimbus/commit/f7649b86427a1ec4d4cea367f3e4a5b2225bfcef) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A source can be one file at a URL: `sources: { name: { url, integrity } }`, read with `api[].spec: { source }`.
  - `nimbus(config, { api: { <collection>: { transform } } })` prepares a spec in Node before Nimbus reads it.

- [#431](https://github.com/cloudflare/nimbus/pull/431) [`18bc6a1`](https://github.com/cloudflare/nimbus/commit/18bc6a1b126e01484104887ac034f264fa6c5cc6) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A reader's saved code sample language is written to the address as `?lang=` on each API page, so it stays there from page to page.

- [#403](https://github.com/cloudflare/nimbus/pull/403) [`5437838`](https://github.com/cloudflare/nimbus/commit/543783860e00b6520acb1d75571ff9ee058ce102) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Request-rendered API pages, their Markdown and `llms-full.txt` parts no longer fail now and then on Workers when requests arrive at the same time.

- [#429](https://github.com/cloudflare/nimbus/pull/429) [`2180bd3`](https://github.com/cloudflare/nimbus/commit/2180bd3c60ba474f755e02c055b1fcbfc08f9a8a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `defineConfig()` reports a key Nimbus doesn't know, such as a typo in `features`, as a type error instead of failing the build.
  - `nimbus(config, { markdown: { processor } })` types `processor` as an Astro Markdown processor.

- [#406](https://github.com/cloudflare/nimbus/pull/406) [`3c26de5`](https://github.com/cloudflare/nimbus/commit/3c26de5c6011946ffd1dd6fe52dbbc92eb0d3d22) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Markdown renders through Sätteri 0.11; pages are unchanged.
  - New sites start on Astro 7.4.8 and Pagefind 1.6.

- [#413](https://github.com/cloudflare/nimbus/pull/413) [`09d6616`](https://github.com/cloudflare/nimbus/commit/09d6616f549ab48f5fcec9beaa991b747b1d4297) Thanks [@MokiMeow](https://github.com/MokiMeow)! - Apply collection-specific lint rules to pages under `src/content` when the collection name differs from its folder name.

- [#414](https://github.com/cloudflare/nimbus/pull/414) [`5523acf`](https://github.com/cloudflare/nimbus/commit/5523acfb0ef198cb42511a87e882452fa8c19a8d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A page's Markdown links a `Card`'s title to its `href`, and turns a `LinkButton` into a link.

- [#428](https://github.com/cloudflare/nimbus/pull/428) [`af6069f`](https://github.com/cloudflare/nimbus/commit/af6069fbf525a02e8a5ebe86c314b17e520fb3d6) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `llms.txt` and `llms-full.txt` keep one link per page when a title holds brackets or a backslash, and a title or description with line breaks stays on its line.

- [#407](https://github.com/cloudflare/nimbus/pull/407) [`9484867`](https://github.com/cloudflare/nimbus/commit/94848678153669d728ae0c8f7220e3c0632c2ee5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `nimbus-docs add migrate` hands your coding agent a recipe that moves an existing docs site to a fresh Nimbus site with every URL kept, its navigation, components, snippets and OpenAPI reference included, and reports what it could not carry over.

- [#426](https://github.com/cloudflare/nimbus/pull/426) [`420dbc7`](https://github.com/cloudflare/nimbus/commit/420dbc7d8145936590044b32a2f94eaa77f9952a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `entry.data` keeps its field types with `docsCollection()` and `partialsCollection()` without `schemaFields`, `docsSchema`, `defineDocSchema()` and `definePartialsSchema()` without `fields`, and `defineSchema()`. `astro check` may now report mistakes these were hiding.
  - `partialsCollection({ schemaFields })` types the declared fields.

- [#405](https://github.com/cloudflare/nimbus/pull/405) [`285b678`](https://github.com/cloudflare/nimbus/commit/285b678ba0afa736503c9f9daa3876ea189fce0f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Search from a deprecated version's page that the build didn't index, such as an older version of an API that puts its version in the query, finds the current pages instead of nothing.

- [#415](https://github.com/cloudflare/nimbus/pull/415) [`60ed8fa`](https://github.com/cloudflare/nimbus/commit/60ed8fa658fd2fff5091c5ff14fad96768790de9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An `Icon` without a `title`, `aria-label` or `aria-labelledby` is hidden from screen readers.
  - A Markdown table's scroll box is a region named by its caption or its column headings.
  - The sidebar and table-of-contents rails follow `--nb-header-height`, and the sidebar's bottom fade shows.
  - The header's section tabs no longer scroll vertically.
  - Utilities on images inside `Frame` apply, so a `dark:hidden` / `hidden dark:block` pair shows one image per theme.
  - The sidebar nav is named, an `Aside` with its own title is announced with its type, the mobile page menu's focus ring shows in forced colours, and prose spacing applies inside tabs.

- [#433](https://github.com/cloudflare/nimbus/pull/433) [`7662895`](https://github.com/cloudflare/nimbus/commit/766289522e02c9a1bb32e79e6336f9b12ee747fb) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Switching between light and dark no longer fades the search bar, the sidebar filter and the active header tab behind the page: transitions are off for the frame that applies the theme.

- [#425](https://github.com/cloudflare/nimbus/pull/425) [`9f0735b`](https://github.com/cloudflare/nimbus/commit/9f0735bbe71b484ce4fdfb219b1409ab82e4da26) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - TypeScript samples and Try it's TypeScript snippet send header values and names with backslashes as written, and keep a `__proto__` header.

## 0.20.0

### Minor Changes

- [#364](https://github.com/cloudflare/nimbus/pull/364) [`98bb186`](https://github.com/cloudflare/nimbus/commit/98bb186b1c9b8eba181698e7bc543d629f7a81da) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `nimbus-docs add <url>` hands the Markdown recipe at an https URL to your coding agent, the same way `add <feature>` does, with a note saying where it came from.

- [#389](https://github.com/cloudflare/nimbus/pull/389) [`a6bede5`](https://github.com/cloudflare/nimbus/commit/a6bede5607493c04c02c1abfb89aa0c763edca4b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The five agent route factories take `{ body }`, a function from the text Nimbus would send to the text to send; the `ETag` and `304` are over what it returns. Use it instead of wrapping `GET` to change a document's body, which kept Nimbus's tag over its own bytes.
  - The build and `nimbus-docs check` warn when a route file calls an agent factory from a shape Nimbus doesn't record, such as `src/pages/[...slug].md.ts`, naming the file to move the call to and the recorded route it may answer ahead of. A prerendered `markdownRoute()` or `markdownSourceRoute()` file at such a shape then fails the build. `migrate` carries an entry.
  - The build's agent surfaces line counts the pages the Markdown routes cover: `Page Markdown: served for 12 of 340 pages`.

- [#374](https://github.com/cloudflare/nimbus/pull/374) [`da9e84a`](https://github.com/cloudflare/nimbus/commit/da9e84a79ad5aab971cfec29bd90b8191e059819) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Agent surfaces follow the site's route files: delete `src/pages/[...slug]/index.md.ts` and no page Markdown is built, linked, advertised or negotiated; the same goes for the `.mdx` source, `llms.txt`, the section indexes and `llms-full.txt`, each by its own route. A Markdown route that covers part of the site publishes Markdown for that part only.
  - `IndexedEntry.markdownUrl` and the page helpers' `markdownUrl` are `undefined` when no route serves them. New `getPublishedLlmsUrl()` returns the `llms.txt` a route serves for a collection, or `null`; `getCollectionLlmsUrl()` is unchanged.
  - The MCP server reads every page whether or not its Markdown is published; `list_pages` and `get_page` return `markdownUrl` only when it is, and `get_page` takes an `offset` to read on from a cut.
  - The build log and `nimbus-docs check` (`nimbus/agent-surfaces`) say which surfaces the routes serve, naming the route files. `astro dev` restarts when one of those files is added or removed.

- [#342](https://github.com/cloudflare/nimbus/pull/342) [`eb60d78`](https://github.com/cloudflare/nimbus/commit/eb60d786ba8057a6123d6c53f4c4b145150a060f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An API page's Authorization section shows each scheme's header example and scopes again, and names HTTP Bearer and Basic schemes (`Authorization: Bearer <token>`); its Markdown names the scheme too.
  - `ApiAuthView` has an optional `httpScheme`, the HTTP scheme lowercased (`bearer`, `basic`).

- [#341](https://github.com/cloudflare/nimbus/pull/341) [`7f146e0`](https://github.com/cloudflare/nimbus/commit/7f146e08af38b207700e275a10ebc4a6b462b2f1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages and their Markdown show fields declared beside a union, such as a DNS record's `id`, `created_on` and `meta` beside its record types: the fields first, then the options that add to them.
  - Object and array-of-object parameters list their fields, as body fields do.
  - A request or response body that isn't an object shows its type, and its badge names its media type instead of "JSON".

- [#375](https://github.com/cloudflare/nimbus/pull/375) [`41a92a6`](https://github.com/cloudflare/nimbus/commit/41a92a69231dd525d5274aff23977fde3a78e69f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Request-rendered API collections no longer bake their pages' Markdown. The `.md` route, `Accept: text/markdown` and MCP `get_page` render it on request from the page record the server already holds, through the serialization the build uses, so the bytes equal the file a build-rendered site writes. Docs pages, static sites and `"build"` collections are unchanged.
  - A page's Markdown response carries an `ETag` of its bytes, and a request that prefers Markdown is answered without rendering the page's HTML.
  - On a site whose `llms.txt`, section `llms.txt` and `llms-full.txt` routes render on request, those documents are no longer baked either: the server makes the indexes from the build's page list when asked, and `llms-full.txt` becomes an index of per-section parts, each assembled on its first request and kept for the build's life; a section over the 25 MiB part limit answers with an index of its sub-sections, sized from the build's records (exact for built bodies, an estimate for pages made on request) without rendering a page, and a part that proves bigger while assembling still stops at the limit. Build-rendered routes keep writing the same files.
  - A versioned API gets one `llms-full` part per version on such a site: `/<api>/llms-full.txt` for the default and, for each other version, the same URL with the version in the query (`?version=v1`, or the family's own parameter) or, for path-versioned families, in the path right after the API's mount (`/api/v1/tags/llms-full.txt`). Query-versioned pages beyond the default are in no index and at no `.md` URL, as before.

- [#347](https://github.com/cloudflare/nimbus/pull/347) [`a2a14f3`](https://github.com/cloudflare/nimbus/commit/a2a14f32103234278e7ede4e3164710053bb54bd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `getApiNav(Astro, { collection, href })` from `@cloudflare/nimbus-docs/runtime` returns the API sidebar opened at one API page, from any route, so a site's own pages can show the same sidebar as its API pages.
  - `ApiSidebarPanel` in `api-sidebar` is that sidebar as one component: the filter, the tree, groups that load when opened, and open groups and scroll kept across pages. `ApiLayout` renders it, and a page of your own renders it with `getApiNav`.
  - With `sidebar: "on-demand"`, the API sidebar can live outside `ApiLayout` without failing the components check.
  - A page of your own can use `DocsLayout` with just a `title`: `sidebar`, `headings`, `breadcrumbs` and `prevNext` are optional.

- [#369](https://github.com/cloudflare/nimbus/pull/369) [`645df3c`](https://github.com/cloudflare/nimbus/commit/645df3c8d734e5c87c81c8e36295a784ec5290a8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - On narrow screens an API operation's request sample comes right after its header, before the fields, so it's on the first screen for most pages.
  - On wide screens the page text sits in a 40rem column beside the request sample, which starts at the top and stays pinned.
  - The description follows the page actions, and the endpoint box shows the operation's path, which opens the full URL in a popover; copy still copies the full URL.

- [#345](https://github.com/cloudflare/nimbus/pull/345) [`dea1e3d`](https://github.com/cloudflare/nimbus/commit/dea1e3dcb2a0d8448bf3cfd39b266523d1e34bf2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - On wide screens an API page's code rail fits the viewport: its header stays put and a long sample scrolls both ways with both scrollbars in view. Code you can scroll gets a focus ring.
  - The endpoint box cuts the server address before the path, so the path stays visible.
  - Spec descriptions get spaced headings and inline-code chips.
  - On wide screens the previous/next bar spans the body and the code rail.
  - A field with more than six allowed values lists every one on an "Allowed values" line, instead of behind a hover tooltip.
  - Request body and Returns have anchors (`#request-body`, `#responses`), and every API section heading gets a "#" link. `headingAnchors()` also links headings inside any `data-nb-heading-anchors` container.
  - CodeGroup's copy button comes before its code in Tab order.
  - Every keyboard shortcut lives in `src/lib/shortcuts.ts`: change a key or set it to `false` to remove it. `[` and `]` go to the previous and next page from anywhere on the page, and readers can turn single-key shortcuts off from the search dialog. `onShortcut`, `syncShortcutHints`, the key labels and the reader's switch are in `@cloudflare/nimbus-docs/client`.
  - A `Switch` component (`nimbus-docs add switch`): an on/off control. The shortcuts switch in the search dialog uses it.

- [#331](https://github.com/cloudflare/nimbus/pull/331) [`c3d3cc6`](https://github.com/cloudflare/nimbus/commit/c3d3cc6e10fbfdb26204dadb4691a46157fb2b55) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A parameter's own `example`, or the first of its `examples` with an inline value, now reaches its API page and Markdown, ahead of its schema's.
  - On a split API home, `ApiHome.anchorParts` says which part holds each heading, and `TOCItem` takes an optional `href`.
  - `homePartTarget()` in `@cloudflare/nimbus-docs/client` tells which heading a click on the home is going to.

- [#378](https://github.com/cloudflare/nimbus/pull/378) [`5bc942d`](https://github.com/cloudflare/nimbus/commit/5bc942d9ebf35d179f261f6ca659813e032dd92d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Add Try it to API pages: with `tryIt` on an API and the `api-try-it` component, readers send requests from the code rail, straight from the browser or through the site's proxy, and see the response.
  - `ApiLayout` and `ApiCodeRail` take the panel through a `try-it` slot.
  - A JSON body can be edited as JSON or as fields; switching keeps every change.

- [#376](https://github.com/cloudflare/nimbus/pull/376) [`28a3df0`](https://github.com/cloudflare/nimbus/commit/28a3df0b44e2f2a2b446c954d8b0f7ea4a31443f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The API code rail shows the reader's saved or linked code sample from the first paint, so it no longer resizes just after the page loads.
  - `choiceStateScript` in `@cloudflare/nimbus-docs/runtime` shows a remembered choice among server-rendered panels before the page paints. Mark the group with `data-nb-choice` (its storage key) and optionally `data-nb-choice-param`, its panels with `data-nb-choice-panel` and optionally `data-nb-choice-kind`, and its `<select>` with `data-nb-choice-select`, then render the script right after the group.
  - If you take the `api-code-rail` update, rename its old attributes in your own CSS, scripts and tests too.

- [#327](https://github.com/cloudflare/nimbus/pull/327) [`03c1609`](https://github.com/cloudflare/nimbus/commit/03c1609ca32cf6e08dea4f781626e8c0935162ed) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - New sites' `DocsLayout` and `ApiLayout` put the page's content before the sidebar in the HTML, so agents and text readers reach it first; pages look the same. The page actions row is a `<nav aria-label="Page actions">`, and the API union explorer's "View X schema →" link, which repeats the branch name's link, is marked `data-markdown-ignore`. `nimbus-docs migrate` lists them for existing sites as optional.

- [#310](https://github.com/cloudflare/nimbus/pull/310) [`d993e42`](https://github.com/cloudflare/nimbus/commit/d993e4288f26b3267447b822fb2304e92edf1962) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Update Astro, Markdown, API parsing, image processing, and starter dependencies. Support Satori 0.63 alongside 0.26, while retaining the declaration bundler that preserves API extension types.

  Node.js 22.23.4 or newer is now required by Nimbus and newly generated sites. Upgrade Node locally and in CI and hosting build environments before updating Nimbus. Sites using Astro below 7.2.10 must also update Astro; new starters use Astro 7.4.2.

  Keep deployment-root sitemap URLs aligned with Astro's canonical URL for static and request-rendered pages, including sites hosted under a base path.

- [#343](https://github.com/cloudflare/nimbus/pull/343) [`372b6a1`](https://github.com/cloudflare/nimbus/commit/372b6a1c49523279716244f3495924ca472889d9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A page can set its language and share-image alt text: `NimbusHead`, `BaseLayout` and `DocsLayout` take `locale` and `socialImageAlt`. The page's `<html lang>`, `og:locale` and JSON-LD `inLanguage` follow it, and a right-to-left language sets `dir="rtl"`, as a right-to-left `config.locale` now does on every page.
  - `og:locale` is written in Open Graph's form (`en_US`) instead of as a BCP 47 tag (`en-US`), and left out when the tag has no two-letter region.
  - `getPageLanguage()` in `@cloudflare/nimbus-docs/runtime` gives a page's `{ lang, dir }`.
  - `HastPluginDefinition` and `HastVisitorContext` are exported from `@cloudflare/nimbus-docs/markdown`, for typing your own plugins.

- [#344](https://github.com/cloudflare/nimbus/pull/344) [`5229f0e`](https://github.com/cloudflare/nimbus/commit/5229f0e6ceb9d85a3f60236d62d89186283429b1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Search: each sub-result is its own option the arrow keys reach, result links leave the Tab order, Home and End move the caret unless a result is active, and a reader on a deprecated version's page searches that version.
  - The search dialog stays open when a text selection is dragged onto its backdrop.
  - The table of contents leaves out headings without an anchor and marks the last real heading active at the bottom of the page.
  - The sidebar filter shows the groups around a matching nested group.
  - The theme toggle shows the right icon from first paint, and a dismissed banner no longer flashes before it disappears.
  - The destructive button's text is readable in dark mode.
  - Steps counts from a Markdown list's own start (`3.`).
  - A failed copy after a successful one shows the copy icon again.
  - Image zoom fills an aspect-ratio frame with a `<picture>`.
  - The hidden note for AI agents is no longer two invisible Tab stops.

- [#396](https://github.com/cloudflare/nimbus/pull/396) [`c3d1f0a`](https://github.com/cloudflare/nimbus/commit/c3d1f0aafba0d42f4c2726695e9caa50244bb886) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `tryIt.testKey` is a public test key that Try it's API key and bearer token fields start with, so a reader can send a request without entering anything.
  - Try it's proxy refuses a request that sets `X-Real-IP`, `True-Client-IP`, `Forwarded`, `X-Forwarded-*` or `CF-Connecting-IP`, so a caller can't pose as another address to the API.

### Patch Changes

- [#385](https://github.com/cloudflare/nimbus/pull/385) [`e9ad838`](https://github.com/cloudflare/nimbus/commit/e9ad838ff2d8e45f658745fcd4b44cf620ccf62e) Thanks [@sansynx](https://github.com/sansynx)! - `add` exits with an error when a component's npm dependencies fail to install, so scripts can detect a partial install.

- [#351](https://github.com/cloudflare/nimbus/pull/351) [`769f831`](https://github.com/cloudflare/nimbus/commit/769f831e05ae9a968f7da61a6501d7a0d15c9f2c) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add` skips a dependency the site already has at the registry's version, and installs a pinned one with its exact version.
  - A failed install or resolve ends with the error mark in a terminal, and prints as an error without one.

- [#327](https://github.com/cloudflare/nimbus/pull/327) [`03c1609`](https://github.com/cloudflare/nimbus/commit/03c1609ca32cf6e08dea4f781626e8c0935162ed) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - An API page's Markdown carries what the page shows: the fields of named and discriminator-mapped union branches, each operation's method and path on tag pages, the full request URL on operation pages, and, on the API home, every endpoint and webhook under its section. An API with more than 150 endpoints lists each section with its endpoint count instead, so its home stays readable in one go. It words them as the page does: "One of the following:", `array of X`, and `maximum: 500 · minimum: 1 · default: 50`. Nested types such as `array<array<number>>` no longer lose their brackets.

  With `schemaPages: true`, a field that chooses between named schemas, such as a DNS record that is an A, MX or CNAME record, still previews them, and a named schema anywhere else in a field, such as an id-or-object field, links to its schema page instead of repeating it. Large APIs with schema pages build several times faster and smaller. Without schema pages, previews are as they were: they're the only place those fields appear.

- [#368](https://github.com/cloudflare/nimbus/pull/368) [`00e64f3`](https://github.com/cloudflare/nimbus/commit/00e64f3a0daef64a2dc0c85e5e82ddd3b44b222e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An API response example is one Tab stop, not two.
  - Long field names and inline code in field descriptions wrap on narrow screens, so API pages no longer scroll sideways on a phone.

- [#398](https://github.com/cloudflare/nimbus/pull/398) [`2467a04`](https://github.com/cloudflare/nimbus/commit/2467a043bdc092ae66a7e8056acc483465acb390) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `nimbus-docs check` and `add adapter-cloudflare` accept `@astrojs/cloudflare` 14.4 instead of asking for 14.3.

- [#346](https://github.com/cloudflare/nimbus/pull/346) [`bdd81f7`](https://github.com/cloudflare/nimbus/commit/bdd81f700367bfa360e8ce559494f919f8069287) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - In `astro dev`, new pages, and collections added to `content.config.ts`, reach pages, Markdown, the sidebar and `llms.txt` without a restart.
  - A site whose `content.config.ts` declares no `docs` collection builds with the starter's docs route, which serves no pages.

- [#386](https://github.com/cloudflare/nimbus/pull/386) [`e564b45`](https://github.com/cloudflare/nimbus/commit/e564b45e8cb949dca4c81933a341685535185a70) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro dev` no longer recompiles the whole content store as a module after each save, which took seconds on sites with a lot of text.

- [#383](https://github.com/cloudflare/nimbus/pull/383) [`673d85d`](https://github.com/cloudflare/nimbus/commit/673d85d857adf404dfb846dd619c75adfea7c477) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Saving a page in `astro dev` no longer reloads every module of the site or renders every page's Markdown again, so large sites answer the next request much sooner.

- [#386](https://github.com/cloudflare/nimbus/pull/386) [`bb935be`](https://github.com/cloudflare/nimbus/commit/bb935bee84b54ee78e614198e8c8aa624d615823) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro dev` no longer slows down on large sites when many files change at once: a file event that changes no page copies nothing. Part of [#379](https://github.com/cloudflare/nimbus/issues/379).
  - A dev server stopped while writing its Markdown files restarts cleanly, instead of answering every request with an asset collision error.
  - `astro sync` no longer renders every page to collect headings it doesn't use, so it finishes sooner on large sites.

- [#352](https://github.com/cloudflare/nimbus/pull/352) [`596a315`](https://github.com/cloudflare/nimbus/commit/596a3157e169bbd5ac02f85d0baff5901a73278d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `lint` and `check` skip re-reading the Astro config when it hasn't changed since the last build: about 300 ms faster per `lint` run.

- [#353](https://github.com/cloudflare/nimbus/pull/353) [`1115c05`](https://github.com/cloudflare/nimbus/commit/1115c05d228acd08dcfaadd417137d312690ad92) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - With nested `llms.txt` sections, an API operation is listed in its resource's or tag's index, as in the sidebar, instead of in a section named after its URL folder (such as `methods`).

- [#355](https://github.com/cloudflare/nimbus/pull/355) [`0d7f997`](https://github.com/cloudflare/nimbus/commit/0d7f997ec775d5c00685c032b6aad53e17309c95) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `llms.txt`, the section indexes and `llms-full.txt` list pages and sections in the sidebar's order (`sidebar.order`, then label) instead of by URL. Pages the sidebar hides follow, by URL.

- [#380](https://github.com/cloudflare/nimbus/pull/380) [`7ace7e0`](https://github.com/cloudflare/nimbus/commit/7ace7e0ad456b6e8387d271513aa1524d8786f6c) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A Markdown, `llms.txt` or `llms-full.txt` request that carries `If-None-Match` with the document's current `ETag` is answered `304 Not Modified`, on request-rendered routes and, on Cloudflare, for the baked files too. A mount's own `llms.txt` now carries an `ETag` like the others.

- [#354](https://github.com/cloudflare/nimbus/pull/354) [`5028b19`](https://github.com/cloudflare/nimbus/commit/5028b19fd9765a29e231571d7c6c60aead317a75) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The Markdown style lint rules run about 9× faster, and the package no longer bundles remark-lint.

- [#349](https://github.com/cloudflare/nimbus/pull/349) [`d056733`](https://github.com/cloudflare/nimbus/commit/d056733e6410ab95f09e6acab3779b444e3dfa59) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `outdated` no longer asks to record a review that matches the installed prerelease.
  - With a preview package on a site scaffolded from a release, `outdated` says the starter comparison is with the latest released tag, so the preview's starter changes don't show yet.

- [#367](https://github.com/cloudflare/nimbus/pull/367) [`4c18262`](https://github.com/cloudflare/nimbus/commit/4c18262b1c8c08ca8d97f7b646f8c1c85c09a2a3) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Generated cURL, TypeScript and Python samples no longer need `@readme/httpsnippet`; only `openapi-sampler` is needed for generated samples, and you can uninstall `@readme/httpsnippet`.
  - A TypeScript sample's options object wraps when its line would pass 80 characters, as the other samples already do.

- [#381](https://github.com/cloudflare/nimbus/pull/381) [`8706622`](https://github.com/cloudflare/nimbus/commit/8706622267e010c26bd1cbde7434657ec69cbb00) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Generated sample URLs are written as browsers send them: a default port such as `:443` is dropped, IP shorthand is expanded, a server URL's own query is kept as written, and query parameters keep the spec's order.
  - A TypeScript sample's options object wraps when its whole line passes 80 characters.
  - A sample with both a `Cookie` header and a cookie API key sends both cookies in one header, in every language.

- [#364](https://github.com/cloudflare/nimbus/pull/364) [`d7609ca`](https://github.com/cloudflare/nimbus/commit/d7609ca0792f17ca4a7b9411426a9d0e4960917a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A sidebar link to a page with `sidebar.hidden` no longer warns that it matches no entry.

- [#365](https://github.com/cloudflare/nimbus/pull/365) [`c4c8fdf`](https://github.com/cloudflare/nimbus/commit/c4c8fdfc73c9d98a3263b4dab483983e003ca780) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A relative link from a source collection's page to a Markdown file its `pattern` excludes stays as written, with a warning, instead of becoming a URL with no page.

- [#366](https://github.com/cloudflare/nimbus/pull/366) [`f7a6af2`](https://github.com/cloudflare/nimbus/commit/f7a6af2a21f9e814fe98d88ec08e8c32a94009c5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Upgrading Nimbus reuses the Vite your Astro already has instead of installing a second copy, which broke type checks of `astro.config.mjs`.
  - `migrate --yes` records the reviewed version without reformatting the rest of `nimbus.json`.
  - With `sidebar: "on-demand"`, the build accepts an `ApiLayout` that renders the sidebar through a component of your own; it still stops the starter's pre-on-demand layout, whose groups wouldn't open.

## 0.19.4

### Patch Changes

- [#338](https://github.com/cloudflare/nimbus/pull/338) [`fb01af8`](https://github.com/cloudflare/nimbus/commit/fb01af8c9161ec38eff84aba73265aed6fc7e4ae) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages' Markdown versions start with a `# Title` line and no longer repeat the description in their frontmatter.
  - `llms-full.txt` no longer repeats an API page's description above its Markdown.
  - Headings in API descriptions keep their structure, demoted below their section, instead of showing as escaped `\###` text.
  - The code copy button comes before its code in Tab order.
  - Following a link to a field inside a collapsed section scrolls once, to the field.

- [#336](https://github.com/cloudflare/nimbus/pull/336) [`41ade23`](https://github.com/cloudflare/nimbus/commit/41ade230d3baa742c8754edd437ed26f2b95ba72) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - API builds that keep `.nimbus/cache` between runs only highlight the code samples that changed.

- [#333](https://github.com/cloudflare/nimbus/pull/333) [`fdb7ba0`](https://github.com/cloudflare/nimbus/commit/fdb7ba0fdd42b2e3df49acf75ca78ba45d82f572) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Large API sites build faster: each repeated description and code sample is rendered once per build.

- [#335](https://github.com/cloudflare/nimbus/pull/335) [`993d5c1`](https://github.com/cloudflare/nimbus/commit/993d5c186a7af2d6d5b9fdcd95eac2dab7823108) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `shiki.css` no longer keeps code styles from earlier releases when CI keeps `.nimbus/cache` between builds. The first build after upgrading prepares every API version again.

## 0.19.3

### Patch Changes

- [#318](https://github.com/cloudflare/nimbus/pull/318) [`728075d`](https://github.com/cloudflare/nimbus/commit/728075d68545c5012d19ddd694c072d68dac0899) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - A `$ref` to an `http(s)` URL, such as one inside an example value, no longer stops an API's prepared pages from being reused between builds. Nimbus never fetches these URLs. References to other local files still prepare the API on every build.

- [#330](https://github.com/cloudflare/nimbus/pull/330) [`549917d`](https://github.com/cloudflare/nimbus/commit/549917dbaeed638143365f2e6ffd564b089f3ccd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - API pages and their Markdown read union branches more clearly:

  - An untitled branch that is itself a union is labelled `Option N`.
  - Branches that share a title are numbered (`Destination 1`, `Destination 2`).
  - An inline scalar branch shows its literals and description.
  - A discriminator union lists the branches no mapping value selects.
  - A field typed as a named union or a named array schema, or where a self-reference stops, shows the schema's name (linked when it has a page).

- [#332](https://github.com/cloudflare/nimbus/pull/332) [`b80ac5b`](https://github.com/cloudflare/nimbus/commit/b80ac5ba304e2deb5d2b36801de18e4abcd87d62) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An `x-nimbus-order` Nimbus ignores now warns: one that isn't a number, or one anywhere but a path operation.
  - API warnings and errors point at their place in the spec with JSON pointers that resolve (`#/paths/~1pets/get`).
  - Each field list cut at the 25,000-field ceiling gets its own warning, naming the list.

- [#317](https://github.com/cloudflare/nimbus/pull/317) [`ca6ec50`](https://github.com/cloudflare/nimbus/commit/ca6ec5044a84a1180da7adda354f4fff8fa3c555) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `astro dev` with the Cloudflare adapter and a `base` serves `bundle: false` API pages and agent endpoint files, instead of failing with "build output file … returned 404".

- [#320](https://github.com/cloudflare/nimbus/pull/320) [`d9337b7`](https://github.com/cloudflare/nimbus/commit/d9337b7f09687c05fb1da5ffaad2e418f18e49f5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `/llms.txt` gives the site description as a `> ` summary, and each section `llms.txt` quotes its index page's description the same way.

- [#320](https://github.com/cloudflare/nimbus/pull/320) [`d9337b7`](https://github.com/cloudflare/nimbus/commit/d9337b7f09687c05fb1da5ffaad2e418f18e49f5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Root-relative links and images in Markdown versions and `llms-full.txt` are absolute URLs on `site`, so they resolve when the file is read away from the site.

- [#320](https://github.com/cloudflare/nimbus/pull/320) [`d9337b7`](https://github.com/cloudflare/nimbus/commit/d9337b7f09687c05fb1da5ffaad2e418f18e49f5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - A request-rendered route that finds no page, such as the starter's docs catch-all, answers a request with `Accept: text/markdown` with a `404` and a short Markdown body linking `/llms.txt` and the sitemap.

- [#324](https://github.com/cloudflare/nimbus/pull/324) [`32949c6`](https://github.com/cloudflare/nimbus/commit/32949c69b0e0bd9159814c0bebf864f403e7d33f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The remote MCP server refuses a JSON-RPC batch with one `400` error instead of running up to 100 calls; send one message per request.

- [#325](https://github.com/cloudflare/nimbus/pull/325) [`35c2a86`](https://github.com/cloudflare/nimbus/commit/35c2a86ef6b85f24b943e59b62f755bb473ef8a1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - A Markdown table's scroll box is a Tab stop in every browser, so keyboard users can scroll a wide table in Safari too.

## 0.19.2

### Patch Changes

- [#309](https://github.com/cloudflare/nimbus/pull/309) [`6c20aff`](https://github.com/cloudflare/nimbus/commit/6c20afff42806719bbf15e87471609ef23c5bd5b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - API pages show every union branch. Inline branches open with their fields at `<base>.<position>` (`source.2.iban`), anchored and citable. A branch that is itself a union carries `variant.union`, and a named branch carries `name` and `title` beside `label`. Field nesting no longer stops at six levels; a list stops at 25,000 fields with a build warning. `x-nimbus-order` on an operation orders its section.

  `ApiFieldView.anchor` is now optional: it is set only on the page that owns the field, so render `id={field.anchor}`. A custom component that requires a `string` needs updating.

- [#307](https://github.com/cloudflare/nimbus/pull/307) [`adbb51d`](https://github.com/cloudflare/nimbus/commit/adbb51dd047f460d7635596887b5e9eb740bb8dd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - A `<link rel="canonical">` in a page's or the site's `head` is the page's only canonical: Nimbus no longer adds its own beside it, and `og:url` and the structured data follow it.

- [#308](https://github.com/cloudflare/nimbus/pull/308) [`c29ffa5`](https://github.com/cloudflare/nimbus/commit/c29ffa56bece852efd060cb9edcd912f0c544d2d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - With Astro's experimental incremental build, a page is rebuilt when its sidebar, breadcrumbs or prev/next links change, not only when its own file does. A page whose loader gives no digest is rendered every build. The first build after upgrading renders every page once.

## 0.19.1

### Patch Changes

- [#293](https://github.com/cloudflare/nimbus/pull/293) [`ff3ad76`](https://github.com/cloudflare/nimbus/commit/ff3ad76c62b74cfbc3f8af3bddaf14b9241b9cd2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Authored code samples render without `openapi-sampler` and `@readme/httpsnippet`: set `samples.generate: []` to publish authored samples only, or one warning says what to install. Authored samples highlight in every language Shiki bundles. A spec with a schema property named `$ref` builds and publishes without reference warnings, and a `$ref` whose value is not a string is reported by its location.

- [#293](https://github.com/cloudflare/nimbus/pull/293) [`85366b6`](https://github.com/cloudflare/nimbus/commit/85366b6f66fe8e1320f0bb79d495941cdab0d1c4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Cheaper API builds and a lighter Worker. The spec is parsed once for the walk and its ref-preserving copy, with a second parse only if the parser ever resolves in place. For an API with `bundle: false`, the "Prepared API pages" line says what changed when a version is rebuilt. Agent files are staged by clone and the search inventory reads the Markdown twins instead of rendering every page again. A server build reads the agent-endpoint manifest from `_nimbus/agent-endpoint-assets/manifest.json` instead of inlining it, and staging fails with a clear error if that file would exceed Cloudflare's 25 MiB static file limit.

- [#293](https://github.com/cloudflare/nimbus/pull/293) [`a806887`](https://github.com/cloudflare/nimbus/commit/a806887d2c18176c7893fad20abe29590f12ff16) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `nimbus-docs check` no longer asks for `rendering.collections` when the `api` config is computed. It takes a zero-argument `apiCollection()` registration as an API collection, skips matching registrations against `api` entries, and says so in a "needs a build" note; the build enforces both.

- [#135](https://github.com/cloudflare/nimbus/pull/135) [`1ee21b9`](https://github.com/cloudflare/nimbus/commit/1ee21b92916d354b2deb5d1f074f0f8f4eefd1e4) Thanks [@dependabot](https://github.com/apps/dependabot)! - Update the interactive prompts to @clack/prompts 1.8.

- [#300](https://github.com/cloudflare/nimbus/pull/300) [`678d1e9`](https://github.com/cloudflare/nimbus/commit/678d1e9b432850a1f7cea19f73fe1049d077e6e8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The dev server works with Astro 7.3.3: content edits refresh Markdown, `llms.txt` and discovery files again, and editing `astro.config` re-indexes collections before the restarted server serves.

- [#293](https://github.com/cloudflare/nimbus/pull/293) [`796f348`](https://github.com/cloudflare/nimbus/commit/796f34858f69e31790eca71373deee5d9a576b32) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add `routes.sections: "hierarchical"` so an API collection's tag pages are served at the tag hierarchy's path (`/api/zero-trust/devices/`) instead of `tags/<segment>/`, and `routes.tagSegments` to set one tag's URL segment. Opt-in under `resource-action-v2`; coordinates and operation URLs do not change.

## 0.19.0

### Minor Changes

- [#265](https://github.com/cloudflare/nimbus/pull/265) [`2440889`](https://github.com/cloudflare/nimbus/commit/2440889264a395db732535475096bea06918f45e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `agents: { discovery: false }` leaves origin-root agent discovery to the site that owns the domain: no `/.well-known/ard.json`, `ai-catalog.json` or `api-catalog`, no `rel="ard"` or `rel="api-catalog"` homepage links, and your own `.well-known` files are kept.

- [#283](https://github.com/cloudflare/nimbus/pull/283) [`ed581a0`](https://github.com/cloudflare/nimbus/commit/ed581a0174af41ad910d07040c6e6fdfbcdf53e9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An API reference can be the whole site: a route at `src/pages/[...slug].astro` serves the API collection at the root. Every URL Nimbus builds for it is root-relative: pages, the version picker, the sidebar, breadcrumbs, Markdown versions, `llms.txt`, the sitemap, `openapi.json` and the API catalog.
  - A site whose `content.config.ts` declares no `docs` collection no longer queries one for the sidebar, so Astro's "collection does not exist" warning is gone. A sidebar that names `docs` still queries it.

- [#273](https://github.com/cloudflare/nimbus/pull/273) [`352a245`](https://github.com/cloudflare/nimbus/commit/352a24590670c2258478742ea1d77d14e8393706) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - A redesigned API reference:

  - The API home lists every endpoint, grouped by `x-tagGroups`, with a filter; large specs load in parts as you scroll. The API route serves the later parts at `/api/index/2/` and on, `noindex` and left out of the sitemap and search; it takes the part size as `homeChunkSize` in both `getApiStaticPaths` and `getApiRoute` (without it, the home is one page), and `getApiRoute` returns the parts as `home`.
  - Section pages list their endpoints name first, with the method and path beneath.
  - The API version picker sits in the header, at every width.
  - Code rail lines sit on whole pixels, with quieter line numbers; section titles are in full ink.
  - The API sidebar's rows match the docs sidebar's.
  - Section page operations gain `method`, `path`, `description` and `deprecated`, and the root page gains an `index` of every endpoint.
  - `getApiRoot` reads an API version's root page from any route; `chunkApiIndex` and `apiIndexRows` split and flatten its index.

  `nimbus-docs migrate` lists the optional steps to adopt it.

- [#274](https://github.com/cloudflare/nimbus/pull/274) [`961e85d`](https://github.com/cloudflare/nimbus/commit/961e85d8b83528f06245e1d701a8a889ee892865) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New sites' share cards show the site's logo, the page's section and its title, on white. A long title shrinks before it's cut and stays within three lines.
  - The card's look lives in the site's `src/pages/og/_card.ts`; the logo is drawn once, in `src/components/logo.ts`, for the header and the cards.
  - `@cloudflare/nimbus-docs/og` fits text by measuring it and renders cards to PNG. It needs `satori` and `@resvg/resvg-js`, optional peers.
  - `getPageSection(page)` returns the label of a page's nearest parent, from the sidebar for docs pages and from the spec for API pages.

- [#274](https://github.com/cloudflare/nimbus/pull/274) [`91eb2e9`](https://github.com/cloudflare/nimbus/commit/91eb2e9bce9b57495d9d8e11158b8b151ba5aefe) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `Card` takes `href`: the whole card becomes the link.
  - Diagram buttons and controls keep their 32px height inside prose.
  - PUT and PATCH method chips meet 4.5:1 contrast in light mode.
  - The version picker and the API field toggle are named by their visible text.

- [#288](https://github.com/cloudflare/nimbus/pull/288) [`aafc259`](https://github.com/cloudflare/nimbus/commit/aafc259793f8a6d88564ba39e7cb71e11cd680ae) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `docsCollection({ markdownFields })` writes the named frontmatter fields into each page's `.md` and `.mdx`.
  - `NestedContent` shows another page's content inside this one, its headings below yours and its section links pointing back to its page.
  - `nimbus-docs add changelog` builds release notes: 10 releases a page, a page per release, and an `@astrojs/rss` feed. Existing changelogs keep working (review entry `changelog-release-notes`).

- [#267](https://github.com/cloudflare/nimbus/pull/267) [`eb1a3a6`](https://github.com/cloudflare/nimbus/commit/eb1a3a64afc6f41ede9bc133756226d712a9a362) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A collection is served where its route file is: `src/pages/products/sdk/[...slug].astro` serves `sdk` at `/products/sdk`, and every URL Nimbus builds follows: pages, sidebar, Markdown versions, `llms.txt`, sitemap, search, social cards, and for an API its versions, `openapi.json` and catalog entry. Sites whose route folders match their collection names build the same output.
  - `getCollectionUrl(collection)` returns where a collection is served, for links in components. A name that isn't a page collection throws.
  - `nimbus-docs check` lists where each collection is served when a route moves one; `check --json` always includes it.
  - Sites that build broken URLs today now fail with an error naming the file and the fix: several routes for one collection with none at its default URL, two collections on one URL, a collection served only from dynamic folders, a docs or version route away from its URL, a page under another collection's moved URL, a route helper in a route whose parameter isn't `slug` (`[...path].astro`), or a route helper running in a route its collection isn't served from.
  - A sidebar `prefix` for a collection served by a route helper is deprecated: the route sets the URL.
  - `getIndexedTopLevel()` groups a moved collection under its URL: a group's `slug` and `label` can contain `/` (`products/sdk`). Components that build `/${slug}/llms.txt` or show `label` should expect it.
  - Two new warnings, from the build and `check`: a second static route for a collection that's already served elsewhere (its pages duplicate the collection's), and a helper route in a nested folder whose `getStaticPaths` Nimbus can't read.
  - `nimbus-docs lint` follows the pages Astro writes for a dynamic redirect (`"/sdk/[...slug]": "/products/sdk/[...slug]"`) instead of taking them for pages, so a redirect to a missing page is reported and `nimbus/redirected-link` finds links through it.
  - `nimbus-docs lint` suggests the new URL for a link into a moved collection (`/sdk/setup` → `/products/kit/setup`), and never suggests the site root or an error page as a near-match. Builds record each collection's URL in `.nimbus/routes.json` for this.
  - `nimbus-docs check` checks collections added since the last build, alongside the ones that build recorded.

- [#268](https://github.com/cloudflare/nimbus/pull/268) [`4b77047`](https://github.com/cloudflare/nimbus/commit/4b7704780030eef2e9b9976a1bd10636de1d5ff9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Request-rendered collections are served where their route file is too, nested folders, kept copies and `base` included. A request-rendered route under a static folder no collection is served from returns not found and logs why; one under a dynamic folder (`[locale]/sdk/`) isn't checked, since its folder depends on the URL. A request-rendered collection's `index` page is listed in the sitemap, search and route checks at the collection's URL (`/products/kit/`), not `/products/kit/index/`.
  - In `astro dev`, moving, adding or removing a collection's route file restarts the server onto the new URLs and logs the redirect to add. Editing a route's template doesn't restart.
  - With the nested `[...section]/llms.txt` route, a collection at a nested URL is linked from the `llms.txt` of the section above it, not only from the root `llms.txt`.

- [#253](https://github.com/cloudflare/nimbus/pull/253) [`3fa357f`](https://github.com/cloudflare/nimbus/commit/3fa357fbd7ad5f2f5910cedaa5b2cbe21a404ae0) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A page collection's files can live anywhere: a glob over a folder outside `src/` gets callouts, components, citations, links, collision checks and lint like a page under `src/content`.
  - A loader with no files gets citations, links, Markdown versions, `llms.txt` and URL collision checks through `withNimbusMarkdown()`.
  - Two files with one slug fail the build in any collection, `.md` files included; in collections made with the factories, so does a byte-identical copy.
  - `sources` in the Nimbus config checks out another git repository at build time; `docsCollection({ source, base })` and `api[].spec: { source, path }` read it.
  - A pinned commit is fetched once and builds offline; a branch builds from its last snapshot when the remote is down.
  - `NIMBUS_BUILD_ONLY` fetches only the sources its collections and `api` entries read; `astro dev`, `astro sync` and `astro preview` start without a source they can't fetch, leaving its collections empty, while `astro build` fails naming what reads it.
  - A `repo` with a token or password in it is refused; credentials come from git.
  - Pages from a source get the source's `editPattern` and no git date.
  - A source page with no frontmatter `title` takes its first heading, else its file name; the sidebar never shows a blank label.
  - Relative links between a source collection's pages (`2-options.md#signal`) become page URLs; a link to a file the collection doesn't publish stays as written, with a warning.
  - A `ref` that starts with `refs/` (such as `refs/pull/12/head`) is used as written.
  - `nimbus-docs check` reports `nimbus/source-floating-ref` and `nimbus/source-unreferenced`.
  - `nimbus-docs lint` reads source snapshots and reports problems by source and repository path; `--fix` never writes them.
  - `nimbus-docs lint` says how many Markdown (`.md`) pages it leaves out.
  - `nimbus-docs add source <name|url>` adds a content source: `git` (`github`, `gitlab`, `bitbucket`), `notion`, or a guide for any provider from its docs URL.
  - `add source notion` has your agent write a Notion loader into the site, with drafts, slugs and ordering from the database's properties. It warns when no row publishes, naming the status values the database uses.
  - `list --type source` lists the sources.
  - Each source guide carries its own route, rendering and sidebar steps, ends with what to report to the user, and prints from its first heading.

- [#270](https://github.com/cloudflare/nimbus/pull/270) [`0b30e24`](https://github.com/cloudflare/nimbus/commit/0b30e24899737c94098df4f9b7b34ea1e9dadb26) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A collection served inside an autogenerated sidebar folder appears in that folder, as a group linking its landing page, so breadcrumbs and previous and next links cross between them. Its `index` page sets the group's label and order, shows only its landing (`hideChildren`) or leaves it out (`sidebar.hidden`); naming it in `sidebar.items`, or linking to its URL there, places it by hand; a labeled `{ autogenerate: { collection } }` group for one links its landing page and holds the collections inside it. A page the sidebar leaves out keeps the breadcrumbs of the folders above it, and a crumb, titled like the page, for each page between there and itself. A docs folder whose only page is its `index` becomes a group to hold such a collection, keeping the page's label. Sites without such a collection build the same sidebar.

- [#284](https://github.com/cloudflare/nimbus/pull/284) [`f256109`](https://github.com/cloudflare/nimbus/commit/f256109df2365de6e371b045abd88320652f4924) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `outdated` and `diff` compare a site scaffolded with an API reference against the starter it came from: the API route and config read as the starter's, and the spec as your own.

- [#244](https://github.com/cloudflare/nimbus/pull/244) [`17bf1ce`](https://github.com/cloudflare/nimbus/commit/17bf1ce27555cb1cfde41384de5cf3baa0ee956d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `NIMBUS_BUILD_ONLY=docs-es` builds one collection, or a comma-separated set, and leaves the others empty; `dev`, `sync` and `check` ignore it with one notice.
  - A slice without the `docs` collection writes its sitemap, search bundle, stylesheet, assets and `llms-full.txt` under its prefix, and drops the root files the root slice serves.
  - The root slice's `llms.txt` lists every collection's `llms.txt`, and search merges the other slices' indexes at runtime.
  - `nimbus-docs lint` checks links into other slices against the previous build's routes, as warnings.
  - A slice build fails on an unknown collection, and on docs version collections split across slices. Slices work under Astro's `base`: every URL a slice serves and advertises is under it.
  - The route list `nimbus-docs lint` checks against reads `_redirects` where the Cloudflare adapter moves it when the site has a `base`, so redirects stay known to link checking.
  - `searchIndex` in `virtual:nimbus/config` names the search bundles as served URLs, base included. The starter's search provider loads its slice's bundle and merges the others.
  - A guide, "Build one locale or one part", with the Worker and zone routes per slice and a workflow that builds the slice a pull request touched.

- [#272](https://github.com/cloudflare/nimbus/pull/272) [`9a65f9f`](https://github.com/cloudflare/nimbus/commit/9a65f9f2190deb1d9032d1df86b0fceb165fc88d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - New sites start on the redesigned starter:

  - A fill-in Introduction as the home page, a Writing pages guide and a Components page replace the sample pages and the landing page.
  - A new type scale, steel accent, code blocks, sidebar and header logo.
  - One pagination bar for the previous and next pages; with focus in the bar, `[` and `]` move between them.
  - Every component part has a `data-slot` to style it by, except sidebar rows, which stay bare so large sidebars stay light.
  - Components wrap long words, URLs and labels instead of overflowing on phones.
  - Text meets 4.5:1 contrast in light mode, Steps are a real list, manual Tabs render one tab list and pair each tab with its panel.
  - Pages mirror correctly in right-to-left languages; code stays left to right.
  - On phones, sites with several sections show them as tabs under the header.
  - Thin, theme-coloured scrollbars.
  - `PageActions` renders extra actions passed as children; the layout passes the Copy MCP URL action that way.

  Existing sites keep their look. `nimbus-docs migrate` lists optional steps to adopt it, the lighter sidebar rows, and the new favicons and asset caching. The registry adds a `variants` lib that Badge and Button install with them.

- [#243](https://github.com/cloudflare/nimbus/pull/243) [`5604125`](https://github.com/cloudflare/nimbus/commit/5604125caf0c1be174a63c5c25da79a6b1f52599) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `agents: { mcp: true }` serves a remote MCP server at `/mcp` with `list_pages` and `get_page` over the published Markdown, plus a Server Card at `/mcp/server-card`, a line in `llms.txt` and an entry in the AI catalog. It needs a server adapter and `@modelcontextprotocol/server`; `nimbus-docs check` reports a missing SDK.
  - Docs pages in the starter show a "Copy MCP URL" page action that copies the server URL when the server is on. On an existing site, run `nimbus-docs diff src/components/ConnectMcp.astro --apply` and `nimbus-docs diff src/components/connect-mcp.client.ts --apply`, then pass `{capabilities.mcpUrl && <ConnectMcp />}` to `<PageActions>` in `src/layouts/DocsLayout.astro`, as the Remote MCP server guide shows.

- [#278](https://github.com/cloudflare/nimbus/pull/278) [`b6d4837`](https://github.com/cloudflare/nimbus/commit/b6d4837d55103351e0e1b1a22599c07e3e877bdc) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Route files say how they render. `nimbus-docs check` reports each route Nimbus manages whose file disagrees with `rendering`, and `check --fix` rewrites it: the `prerender` line, getStaticPaths on built routes only, and the collection name in a collection route's page helper. Without `rendering`, Nimbus builds every one of these routes ahead of time, a collection route such as `src/pages/sdk/[...slug].astro` included. `rendering` still wins at build, which now warns once and lists the files.
  - A built dynamic route with no getStaticPaths fails the build, naming the file; Astro can't build it.
  - The page helpers take the collection as a second argument, such as `getCollectionPage(Astro, "sdk")` or `getApiRoute(Astro, "api", { homeChunkSize })`, so a request-rendered route needs no getStaticPaths to say which collection it serves. A route whose getStaticPaths and helper name different collections fails with `nimbus/collection-route-mismatch`.
  - `add adapter-*` updates route files after setting `rendering`, and its recipes run `check --fix`.
  - `outdated` and `diff` compare starter route files in the site's own mode, so a route `check --fix` edited doesn't read as a local change.
  - The starter's Markdown, `llms.txt` and docs page routes drop `export const prerender = true`; the site's `output` and `rendering` decide how they render. A scaffold with a server adapter writes its route files in the mode its `rendering` gives them.

- [#277](https://github.com/cloudflare/nimbus/pull/277) [`6c4a633`](https://github.com/cloudflare/nimbus/commit/6c4a633c9988d164aaf1d4c4c73e7b62655c9543) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Previous and next links never point a page at itself, when the sidebar reaches a page twice: a group landing that is also a child link, a page linked from two groups, or an anchor link after its page.
  - An isolated sidebar (`isolate.boundaries`) starts with the group's landing page instead of dropping it, labeled "Overview" under `indexDisplay: "overview-leaf"` unless the page sets its own `sidebar.label`. The landing page gains previous and next links.
  - A labeled `{ autogenerate: { collection } }` group starts with the collection's landing page at any depth. A collection served one segment deep, such as `/sdk`, now gets the landing row ("Overview"), previous and next links, and a linked breadcrumb; set `sidebar.group.hideIndex: true` on its `index` page to leave it out.
  - On request rendering, `/index`, `/<collection>/index` and `/<version>/index` return 404 instead of a copy of the landing page, as built pages do.
  - `nimbus-docs check` stops listing and checking a collection deleted since the last build, and notes once that the last build's collection list is out of date.
  - API descriptions keep text the HTML sanitizer doesn't know as a tag, such as `metadata.<key>`, as text instead of dropping it. `<script>` is still removed, and other unknown tags render as inert text.
  - Code samples for an `apiKey` in a cookie send it as a cookie, such as curl's `--cookie 'session=<session>'`, instead of as a header.

- [#260](https://github.com/cloudflare/nimbus/pull/260) [`0c31e84`](https://github.com/cloudflare/nimbus/commit/0c31e846a224f92eb66552b7e58183ca2e4cccb9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add --overwrite` without a terminal keeps components you've edited and exits 1; `--overwrite --yes` replaces them and says how many carried edits.
  - `add a b` installs both; an unknown slug stops before anything is installed.
  - `check` says an optional upgrade stays listed until `migrate` records the version as reviewed.
  - New pnpm sites build pages with local images: `sharp` is a starter dependency.
  - `astro build --root <site>` from another folder finds the social-card font.

### Patch Changes

- [#266](https://github.com/cloudflare/nimbus/pull/266) [`662c1c8`](https://github.com/cloudflare/nimbus/commit/662c1c89605172cd2fd0f4e66b188009b4d1492a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add adapter-cloudflare` in a coding agent session wires the adapter as it does from a shell; the agent gets the recipe only where the CLI can't edit the config safely.
  - `check` reports a missing `@scalar/openapi-parser` for sites with API collections, and `check --fix --yes` installs it.
  - Without a terminal, `check` suggests `--fix --yes` or editing by hand, whichever `--fix` can do; `migrate --print` on a preview build says reviews start on a release.

- [#273](https://github.com/cloudflare/nimbus/pull/273) [`87f4536`](https://github.com/cloudflare/nimbus/commit/87f4536e8c60f3f2888de9b93fbbdf8ad5862553) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The API sidebar lists webhooks in a Webhooks group at the end.
  - A webhook page no longer shows the API's own top-level security as the receiver's auth.

- [#288](https://github.com/cloudflare/nimbus/pull/288) [`aafc259`](https://github.com/cloudflare/nimbus/commit/aafc259793f8a6d88564ba39e7cb71e11cd680ae) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - In dev on a Cloudflare site that prerenders with Node, a page's Markdown version follows edits to the page and to `content.config.ts` instead of failing until a restart.

- [#284](https://github.com/cloudflare/nimbus/pull/284) [`f256109`](https://github.com/cloudflare/nimbus/commit/f256109df2365de6e371b045abd88320652f4924) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro dev` no longer warns that the `docs` collection doesn't exist on a site without one.

- [#287](https://github.com/cloudflare/nimbus/pull/287) [`8a43a6c`](https://github.com/cloudflare/nimbus/commit/8a43a6ca437571606731823c84a0ea3b30894637) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Error messages link to the docs pages' new addresses on nimbus-docs.com.

- [#263](https://github.com/cloudflare/nimbus/pull/263) [`46ecb84`](https://github.com/cloudflare/nimbus/commit/46ecb848379db22af91b828ba0c12c66dc4de87e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `nimbus/image-ref` checks image paths under Astro's `base`: an inline image needs the base written and a reference definition must not repeat it. `lint --fix` repairs both when the file is in `public/`. Its `ignore` patterns are written without the base, as for links.
  - Under a base, `nimbus-docs lint` now reports inline images written without it, such as `/arch.png`, which can fail CI where it passed before. Those images return 404 on the deployed site.

- [#271](https://github.com/cloudflare/nimbus/pull/271) [`f491c71`](https://github.com/cloudflare/nimbus/commit/f491c712da5bb569e4289943e490d9591075ea5f) Thanks [@mvvmm](https://github.com/mvvmm)! - - `astro dev` renders a page's headings when the page is first requested, not every page at content sync. Startup and each file save no longer scale with the number of docs.
  - Builds are unchanged.

- [#264](https://github.com/cloudflare/nimbus/pull/264) [`68b9f7c`](https://github.com/cloudflare/nimbus/commit/68b9f7c8c3f2628ed1d27299d0cc66f096211848) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The API catalog and `ard.json` list every visible API version: a query-addressed version at its query URL, and the non-default versions of a `bundle: false` collection, whose specs are now published too.
  - Homepage `Link` headers advertise only API family defaults and link to the complete catalog, keeping response headers independent of version count.
  - `AgentApiPublication.markdownUrl` is now optional, because versions without a Markdown reference have none. Code that reads it from `@cloudflare/nimbus-docs/types` or `virtual:nimbus/agent-capabilities` must handle `undefined`.

- [#252](https://github.com/cloudflare/nimbus/pull/252) [`a7ea698`](https://github.com/cloudflare/nimbus/commit/a7ea698585994e56fcba3d449aa09abf7aec4dc9) Thanks [@sansynx](https://github.com/sansynx)! - `nimbus-docs check` now reports a missing server adapter for `agents.mcp`, request rendering and `api` with `bundle: false`, and a missing MCP SDK, before a build. Adapter errors name every supported host instead of suggesting Cloudflare first. The placeholder `site` warning names Cloudflare Workers only when no other adapter is configured, so a Node site with a leftover `wrangler.jsonc` no longer gets it. The MCP server keeps serving requests on a connection after it rejects an oversized body. Preview builds report starter freshness and diffs correctly, `add adapter-*` keeps the adapter's version range, and `agents: { MCP: true }` suggests `mcp`.

- [#282](https://github.com/cloudflare/nimbus/pull/282) [`e983040`](https://github.com/cloudflare/nimbus/commit/e9830401bc788f3cc5eccf1935cb82cb3bf78290) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The package READMEs describe Nimbus as the authoring tool for docs, with the CLI by task and the scaffolder's options.

- [#285](https://github.com/cloudflare/nimbus/pull/285) [`d45764d`](https://github.com/cloudflare/nimbus/commit/d45764d1e415c7cf888938c93ac2e5feabfdbb22) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `migrate`'s redesigned-starter step lists `src/components/logo.ts`, which the new `Logo.astro` imports.
  - Search results for API pages keep an operation's name, method and path apart, and no longer index the API home filter's Retry button.

- [#287](https://github.com/cloudflare/nimbus/pull/287) [`8758eeb`](https://github.com/cloudflare/nimbus/commit/8758eebf6ede1ddd9b65935a874711ceb9dc9abd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `lint` and `check` accept relative links between a content source's pages, which the build turns into page URLs.
  - Search in a slice of several collections skips the other collections' bundles instead of failing. `@cloudflare/nimbus-docs/client` exports `mergeSearchIndexes`, which the starter's search provider uses.
  - API operation pages keep field names, types and labels apart in search, and leave the expand controls out.
  - The search button's accessible name starts with its visible label, and API pages name their sidebars.

- [#287](https://github.com/cloudflare/nimbus/pull/287) [`8758eeb`](https://github.com/cloudflare/nimbus/commit/8758eebf6ede1ddd9b65935a874711ceb9dc9abd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add adapter-cloudflare` on a pnpm site declines workerd's build script first, so the install no longer fails.
  - A slice's Markdown images are published under its prefix, and Markdown images load in `astro dev`.
  - WebMCP search covers every slice, like the search dialog. On an existing site, pass `searchIndex` to it as the starter's `WebMCP.astro` does.
  - Search excerpts for request-rendered pages read as text, not Markdown syntax.
  - `add --overwrite` names the files that carry your edits.

- [#272](https://github.com/cloudflare/nimbus/pull/272) [`ba39e21`](https://github.com/cloudflare/nimbus/commit/ba39e21e8716be3acd55656d73c479376d0a020b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Relative images now load in a page's Markdown version and in `llms-full.txt`.
  - `check` and `lint` no longer count a Markdown partial as an unlinted page.
  - Search results no longer show a code block's title and language joined to its first line.

## 0.18.1

### Patch Changes

- [#247](https://github.com/cloudflare/nimbus/pull/247) [`b98bd3f`](https://github.com/cloudflare/nimbus/commit/b98bd3f232478d98c02e6b860ed86ad24454abc0) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Generated `_headers` rules leave out any header the site's own `_headers` already sets for that path, site-wide rules included, so hosts no longer send doubled values such as `Access-Control-Allow-Origin: *, *`.

- [#250](https://github.com/cloudflare/nimbus/pull/250) [`d664242`](https://github.com/cloudflare/nimbus/commit/d664242d7913daea36eabe11590a4592fa7c0339) Thanks [@sansynx](https://github.com/sansynx)! - Keep application warnings visible during concurrent OpenAPI specification publication.

- [#257](https://github.com/cloudflare/nimbus/pull/257) [`e9a4360`](https://github.com/cloudflare/nimbus/commit/e9a4360ec80e3c7616a564dfaa5283b23013a87a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New Cloudflare projects, and `nimbus-docs add adapter-cloudflare` when `wrangler.jsonc` has no valid date, get a `compatibility_date` the installed Workers runtime supports instead of today's date, so local dev starts.

## 0.18.0

### Minor Changes

- [#229](https://github.com/cloudflare/nimbus/pull/229) [`a04304c`](https://github.com/cloudflare/nimbus/commit/a04304cac1eb7ebf0eed1e23a943da46ab16f7eb) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A page or reusable snippet with only frontmatter builds, and its Markdown version is just its title and source.
  - A snippet included inside a list item or quote keeps that structure in the page's Markdown version.
  - `llms.txt` names each section for its index page's title, such as "Guides" instead of `guides`.
  - Documentation search results link to the page itself instead of a URL ending in `#`, and excerpts no longer include the page actions.
  - The Markdown version of an API page names each field as the page does, with its full coordinate beside it for citing.

- [#232](https://github.com/cloudflare/nimbus/pull/232) [`d655e86`](https://github.com/cloudflare/nimbus/commit/d655e863e247e1510102f7f0e01372f5b6fd9333) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages link to the previous and next page in sidebar order, even when a group is collapsed.
  - Error responses start collapsed; a link to one, or to a field inside it, opens it.
  - A sidebar link to an API or docs-version mount, such as `/api`, no longer warns.
  - Operations that fall back to a coordinate route print one summary line, so other warnings stay visible.
  - Samples and the endpoint card keep a server URL's query after the path.
  - Response toggles meet 4.5:1 contrast in light mode, field anchors work on touch screens, and "Authorisation" reads "Authorization".

- [#211](https://github.com/cloudflare/nimbus/pull/211) [`4a841cb`](https://github.com/cloudflare/nimbus/commit/4a841cb503d246e83b9dd921df5f6b85d492350a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Add `bundle: false` to an `api` entry to serve a very large or many-version API from static assets instead of the server bundle. Unchanged pages are shared across versions, and unchanged versions aren't prepared again on rebuild. Needs `src/live.config.ts` registering `apiPagesLoader` from `@cloudflare/nimbus-docs/live`; the build shows the snippet. The build suggests the option when an API's bundled page data passes 16 MiB.
  - Add `getVersionSwitchUrl` and `getApiVersionHead` for version pickers and heads in every rendering mode; the starter's picker and API layout use them.

- [#212](https://github.com/cloudflare/nimbus/pull/212) [`94ebe52`](https://github.com/cloudflare/nimbus/commit/94ebe52791ddacaba0980f4cd932026dd9c0e98d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - API pages show the sidebar filter. With `sidebar: "on-demand"` it also finds pages the sidebar hasn't loaded.

- [#222](https://github.com/cloudflare/nimbus/pull/222) [`e15eea7`](https://github.com/cloudflare/nimbus/commit/e15eea75458f7cc21ecbf38ec28aaa8ada716077) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - New `api[].extensions` option: list the `x-*` fields to keep, and their values are copied onto API pages as `page.extensions` and `field.extensions` for your components to render.

- [#214](https://github.com/cloudflare/nimbus/pull/214) [`825ffcf`](https://github.com/cloudflare/nimbus/commit/825ffcf7a4f6de2102e0af44f16bb788c5644ca4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - API reference pages show the version picker for versioned APIs, in the sidebar and the mobile navigation.

- [#211](https://github.com/cloudflare/nimbus/pull/211) [`02f53a1`](https://github.com/cloudflare/nimbus/commit/02f53a1228fb0ff84ae12e1d238b0454c30376f6) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `versionMode` is now `versionUrl`: `versionUrl: { in: "query" }` selects the version with `?version=` instead of `?api-version=`, and old links redirect. Set `param` to use another name (review entry `api-version-url`).

- [#240](https://github.com/cloudflare/nimbus/pull/240) [`381b37a`](https://github.com/cloudflare/nimbus/commit/381b37aa9ba313e05103308172401f7af2c7f1b8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `og:image:width` and `og:image:height` describe the image: generated cards stay 1200 × 630, a `socialImage` file in `public/` is measured at build time, and any other image gets no size tags. `NimbusHead` takes `socialImageSize` to set them for an image Nimbus can't measure.
  - The sitemap has `<lastmod>` on every documentation page, from frontmatter `lastUpdated` or the page's last commit, and `/sitemap.xml` is a copy of `sitemap-index.xml` unless the site serves its own.
  - The starter's `BaseLayout` passes `socialImageSize` through to `NimbusHead`, and the 404 page recipe writes the new title and `noindex`.
  - On a shallow clone, pages get no git dates instead of the wrong one, and the build says how to fetch the history.
  - The 404 page's title is `Page not found | <site>` and the page is `noindex`.

- [#233](https://github.com/cloudflare/nimbus/pull/233) [`1f2ce43`](https://github.com/cloudflare/nimbus/commit/1f2ce439031622f882ae39093a7bd0dc4c0621f6) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New sites open content images at full size on click. On an existing site, run `nimbus-docs add image-zoom` and render `<ImageZoom />` in `src/layouts/DocsLayout.astro`.

- [#238](https://github.com/cloudflare/nimbus/pull/238) [`315ab66`](https://github.com/cloudflare/nimbus/commit/315ab66d9a89c833ef61501c2bf129d05052144b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A `resource-action-v2` route convention publishes tag pages at lowercase URLs, such as `/api/tags/user-management`, with the same operation URLs as `resource-action-v1`. Existing conventions, and sites without `routes`, are unchanged.
  - The API reference recipe sets `resource-action-v2` on new sites and resolves the route collisions the build reports.

- [#224](https://github.com/cloudflare/nimbus/pull/224) [`79b05ef`](https://github.com/cloudflare/nimbus/commit/79b05efb52ef79876113bfeef67aaeae794193bd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New `markdown.features` option turns on Sätteri syntax, such as `{ headingAttributes: true }` for `## Install {#install}` or `{ math: true }`. Pages, generated Markdown, reusable snippets and lint all follow it. New sites start with heading ids on.
  - Generated Markdown drops `{/* comments */}`.
  - Invalid MDX reports the file, line and fix instead of an internal error.

- [#226](https://github.com/cloudflare/nimbus/pull/226) [`dd95e97`](https://github.com/cloudflare/nimbus/commit/dd95e97eb6c54f2ff059770b3f2ae99d123c42f6) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New `math()` Markdown plugin typesets `$…$`, `$$…$$` and ` ```math ` at build time as native MathML, with no math JavaScript. Add `math()` to `markdown.hastPlugins` and `math: true` to `markdown.features` to use it.

- [#236](https://github.com/cloudflare/nimbus/pull/236) [`fb759c5`](https://github.com/cloudflare/nimbus/commit/fb759c5f3ceae20612025473de1a86e617b5d41e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - With the section route at `src/pages/[...section]/llms.txt.ts`, each sub-folder gets its own `llms.txt`, and its parent's index links to it under "Sections". New sites have this route; a `[section]` route keeps today's one index per top-level section.
  - An `llms-full.txt` over 25 MiB becomes an index of one `llms-full.txt` per section, split further where a section is still too big, so the site deploys to Cloudflare.
  - `LlmsEndpointReference` (from `@cloudflare/nimbus-docs/agent-endpoints`) adds `surface: "full"` on section references, for the per-section `llms-full.txt` files.

- [#224](https://github.com/cloudflare/nimbus/pull/224) [`79b05ef`](https://github.com/cloudflare/nimbus/commit/79b05efb52ef79876113bfeef67aaeae794193bd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Starter fixes:

  - The theme toggle no longer submits a surrounding form, reports its state to screen readers, and still switches when storage is blocked.
  - Closing a dialog no longer releases another overlay's scroll lock.
  - "Copy page" works in Safari, and a failed command copy shows it failed.
  - In search, Enter on the close button closes the dialog, and status messages are announced.
  - `<Render>` params can't replace registered components; small fixes to breadcrumbs and the mobile table of contents.
  - Banner content is rendered as written, like the rest of the site's content.

- [#223](https://github.com/cloudflare/nimbus/pull/223) [`c39fdfc`](https://github.com/cloudflare/nimbus/commit/c39fdfcb2c0a31c6cd34d10e5a83e1f563c697ce) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The docs version picker no longer appears on pages outside the docs versions, such as API reference and blog pages.

### Patch Changes

- [#228](https://github.com/cloudflare/nimbus/pull/228) [`6d4bd68`](https://github.com/cloudflare/nimbus/commit/6d4bd689ace90518b2ea9ec007ebfaedadefc25b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add` reports components whose files already match the registry as up to date, and `--overwrite` lists each file it replaces, asking first in a terminal when you've edited the component.
  - `add --overwrite` detects edits to components that came with the starter from the starter release your site came from, so it replaces untouched ones without asking.
  - `add` adds a component's missing files even when it keeps your edited ones, and lists each file it adds, replaces or keeps.
  - `add` no longer suggests registering a component that `components.ts` already registers.
  - Upgrade reviews about API reference pages are skipped on sites without an API collection.
  - `outdated` says when a newer Nimbus is out, when the reviewed version only needs recording, and when a registry dependency is installed below the version a component needs.
  - `diff --apply` on a file only you changed reports there's nothing to pull, without failing.
  - `diff`, `outdated` and `migrate` explain preview builds instead of asking for a baseline.

- [#219](https://github.com/cloudflare/nimbus/pull/219) [`942c57b`](https://github.com/cloudflare/nimbus/commit/942c57b47ab204d52a5b50e9339878095c365ef4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Generated code samples for `multipart/form-data` request bodies now send every part, with file fields as `<name>` placeholders, instead of only the `Content-Type` header.

- [#223](https://github.com/cloudflare/nimbus/pull/223) [`c39fdfc`](https://github.com/cloudflare/nimbus/commit/c39fdfcb2c0a31c6cd34d10e5a83e1f563c697ce) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Generated API samples use `<base-url>` when a spec has no server or a relative one, instead of an invented host, and fill server variables from their defaults.
  - OpenAPI 3.2 tag `parent` no longer prints a warning for each tag that uses it.
  - `nimbus-docs add api-layout` ends by pointing to the API route instead of `src/components.ts`.
  - The Markdown version of an API page fences cURL samples as `bash`.

- [#220](https://github.com/cloudflare/nimbus/pull/220) [`cd7f0da`](https://github.com/cloudflare/nimbus/commit/cd7f0da35c85827c56115093f83db354c239aa45) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Request field lists no longer show properties marked `readOnly` across schema alternatives, and response field lists no longer show those marked `writeOnly` across alternatives. Synthesized examples use the selected alternative; authored examples retain their values. Webhook payloads read like responses. Cite a `readOnly` field under the response.
  - A string example under a non-JSON media type such as `application/x-ndjson` is sent verbatim in generated samples.
  - Object form examples with media-type parameters such as `; charset=utf-8` generate per-field samples; authored encoded strings keep their bytes.

- [#234](https://github.com/cloudflare/nimbus/pull/234) [`1b546af`](https://github.com/cloudflare/nimbus/commit/1b546af12671df9d061106d4fad90e3a102c30f8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro dev` and `astro check` no longer delete the build's page-collection list, so `nimbus-docs check` runs its page-collection checks after a build.
  - `nimbus-docs lint` and `check` say when the lint rules in your Astro config changed since `.nimbus/lint.json` was written, and to run `astro sync`.
  - `check` marks a scope that skipped some checks `◐ ok, partly checked`, and says `--types` covers `.ts` and `.tsx` files only (run `astro check` for `.astro`).
  - `nimbus-docs check --help` lists `check`'s own flags.
  - The adapter warning for `@astrojs/cloudflare` 14.2.x says only a cold `astro dev` can fail; builds aren't affected.
  - An invalid API spec, such as Swagger 2.0, fails the build with its message and no stack trace.
  - Request-rendered routes that export `getStaticPaths()` get one line explaining that the rendering policy renders them on request.
  - On a static Cloudflare site with `trailingSlash: "always"` and `build.format: "file"`, the build and `check` warn that every `/page/` link redirects, and name the `wrangler.jsonc` fix.
  - Repeated API spec warnings that differ only by source print once, with a count.
  - `lint --rule nimbus/mdx-syntax` says the syntax check always runs.

- [#211](https://github.com/cloudflare/nimbus/pull/211) [`ff1cd57`](https://github.com/cloudflare/nimbus/commit/ff1cd57a3a7b570edfe435ee2ae8d439c4c93812) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Load `@iconify-json` icon sets from the site root, so a build started from another directory still finds them.

- [#237](https://github.com/cloudflare/nimbus/pull/237) [`7a07851`](https://github.com/cloudflare/nimbus/commit/7a078511fbe25059b484e67dfca299eb2663733d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Search is indexed however `astro build` is started, including `./node_modules/.bin/astro build`.
  - A site's `pagefind.yml` applies when the build starts from another folder with `--root`.
  - The build says to install Pagefind only when it isn't installed.

- [#230](https://github.com/cloudflare/nimbus/pull/230) [`25d21cf`](https://github.com/cloudflare/nimbus/commit/25d21cfa369f81bb6fe563f5f774dda1a6b41072) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Server scaffolds for Node, Vercel, and Netlify render docs pages on request, so Markdown negotiation works on them.
  - Scaffold into `.` or an empty folder, including a freshly cloned repository.
  - New repositories get a first commit; scaffolding inside an existing repository no longer creates a nested one.
  - `npm create` installs a handful of packages instead of the whole framework.
  - A missing package manager fails before anything is written, and a mistyped flag suggests the right one.
  - Yarn sites ignore `.yarn/` the way Yarn recommends, and pin Yarn inside a folder that pins another package manager.
  - The starter's `AGENT.md` explains sidebar groups, order, and links.
  - `nimbus-docs check` and `--help` show commands for your package manager.

- [#213](https://github.com/cloudflare/nimbus/pull/213) [`7350707`](https://github.com/cloudflare/nimbus/commit/7350707bd6019167892f291dd1726ab30e1f855c) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - When an API's spec can't be published because a `$ref` isn't a reference string, the build warning names where it is instead of printing `[object Object]`.

- [#227](https://github.com/cloudflare/nimbus/pull/227) [`ea8712d`](https://github.com/cloudflare/nimbus/commit/ea8712d92a5203f6c59dc98729301a99e65b8f7e) Thanks [@sansynx](https://github.com/sansynx)! - Add UTF-8 Content-Type headers for prerendered llms indexes, full documents, page Markdown, and robots.txt. Keep rules scoped to Nimbus file paths and preserve explicit owner Content-Type policies.

## 0.17.0

### Minor Changes

- [#204](https://github.com/cloudflare/nimbus/pull/204) [`a8e0d02`](https://github.com/cloudflare/nimbus/commit/a8e0d02232da3e0e9f6e1bb619651993403ca504) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Agent files follow the rendering policy: a page's `index.md`/`index.mdx` renders in its collection's mode, a section's `llms.txt` in the mode of the collection it lists, `llms.txt`/`llms-full.txt` in `rendering.default`, and homepage Markdown in the root collection's mode. Mounted collections get their own agent routes, copied starter routes keep working unchanged, and static sites don't change.

- [#201](https://github.com/cloudflare/nimbus/pull/201) [`855091c`](https://github.com/cloudflare/nimbus/commit/855091cb8403c78f9c62b8278b62027262b4c237) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add `samples.generate` to choose which languages Nimbus generates code samples in, and fix generated samples and examples that sent different values from the page.

  - **`samples.generate`:** set `samples: { generate: ["curl"] }` on an `api` entry to generate only a cURL request, instead of cURL, TypeScript, and Python, on every operation. `[]` generates none, so operations show only their authored `x-codeSamples`. The default is unchanged: all three. `samples.keepGenerated` still picks the generated languages shown next to authored samples; each of its languages must now also be in `generate`.
  - **Python and TypeScript bodies:** in Python, a string containing a newline, carriage return, or tab no longer breaks the sample with a `SyntaxError`, and object keys with quotes or backslashes stay valid. In both languages, a backslash is no longer read as an escape (`C:\\temp\\new` was sent with a tab and a newline), including in text bodies such as `text/plain`. A JSON body of `false`, `0`, or `""` is now sent instead of dropped.
  - **cURL bodies:** a body containing `'` was passed through an unquoted heredoc, so the shell collapsed backslashes and ran `$NAME` and backticks in the example when the sample was pasted. The heredoc is now quoted.
  - **Form bodies:** `application/x-www-form-urlencoded` bodies were dropped from every sample and are now sent in all three languages. A property with an `encoding` entry follows OpenAPI: `style`, `explode`, or `allowReserved` select query-style serialization, and an entry without them sends the value as its `contentType`, so an object is sent as JSON. A property without an entry nests objects in brackets (`metadata[plan]=pro`), repeats the name for each item of a scalar array (`tags=a&tags=b`), and indexes arrays of objects (`items[0][price]=p_1`). A string example is read as an encoded form; a form example with no fields sends no body. `multipart/form-data` bodies are still omitted.
  - **Form encoding:** explicit JSON content types serialize scalar values as JSON before form encoding. `allowReserved: true` preserves valid percent-encoded triples and safe reserved characters without double encoding; form delimiters and unsafe characters remain encoded.
  - **cURL text bodies:** a body starting with `@` is sent as text instead of uploading the file it names.
  - **Joined form values:** a `,`, `|`, or space inside an array item no longer reads as a separator with `explode: false`, unless `allowReserved: true` leaves a `,` unencoded.
  - **Empty form field names:** cURL now sends `=value` like the other languages.
  - **Request example:** an operation without code samples, such as with `samples.generate: []`, shows its request example on the page.
  - **Swagger 2.0:** a Swagger 2.0 document now fails the build with `Swagger 2.0 isn't supported. Convert it to OpenAPI 3.x first.` and the document's path, instead of building pages with no server URL, `unknown` parameter types, and missing response schemas. The API reference docs show how to convert one before each build.

  If the installed httpsnippet writes a body differently from the layout Nimbus corrects, that language's sample is left out rather than shown with an unescaped body. Authored `x-codeSamples` are unchanged. New sites scaffolded by `create-nimbus-docs` use this release.

- [#207](https://github.com/cloudflare/nimbus/pull/207) [`d77ff08`](https://github.com/cloudflare/nimbus/commit/d77ff0888964d78e86f01cf6570c032836898d26) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A request-rendered API family can set `versionMode: "query"`: one URL per operation, the version in `?api-version=` (absent means the default, unknown is 404, hidden versions reachable by query only). Generated same-version links carry the query; discovery covers the default version at version-free URLs; non-default pages are `noindex` with the default counterpart as canonical. Path mode stays the default and is unchanged.
  - API version ids may contain dots, and must start and end with a letter or digit. An id like `-v1` or `v1-` now fails validation; rename it.

- [#198](https://github.com/cloudflare/nimbus/pull/198) [`86b573a`](https://github.com/cloudflare/nimbus/commit/86b573a8e46ce83b8af879b3bfab8417bfc7d0e8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Skills in `skills/<name>/SKILL.md` folders are published at `/.well-known/agent-skills/` with a discovery index, archives for multi-file skills, and digests.

- [#199](https://github.com/cloudflare/nimbus/pull/199) [`b8a8dbd`](https://github.com/cloudflare/nimbus/commit/b8a8dbd45eb69d980113ae982130aefba947fdc5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Sites with API collections publish every spec, including hidden versions, as one self-contained `openapi.json` at its mount path, and list each visible API in an RFC 9727 catalog at `/.well-known/api-catalog`. Set `publishSpec: false` to keep a spec private.

- [#195](https://github.com/cloudflare/nimbus/pull/195) [`b685092`](https://github.com/cloudflare/nimbus/commit/b6850929ba3219614aeb5da1cee2cde2c5bfd190) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Add discovery files, homepage Markdown, and Link headers to all sites.
  - Add editable Content Signals to the starter's robots.txt.

- [#205](https://github.com/cloudflare/nimbus/pull/205) [`7b76521`](https://github.com/cloudflare/nimbus/commit/7b765216aba248882e3d35c1226f9e63bb47e279) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Sidebar groups are native `details`/`summary` with one class per row type, a CSS caret, and no animation; a group's landing page lists as an "Overview" child row. Each page renders one sidebar tree, shared by the desktop rail and the mobile drawer, and a large sidebar's page HTML drops by roughly 80%. The state scripts drive the old copied markup too.

- [#203](https://github.com/cloudflare/nimbus/pull/203) [`62d7956`](https://github.com/cloudflare/nimbus/commit/62d79561b3cdbe05342b9858c9eafd1da9e12d5a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Only collections made with Nimbus's helpers (`docsCollection()`, `componentsCollection()`, `withNimbusMarkdown()`) become pages; every other collection is plain Astro data with no naming rule, and the `_` prefix convention is removed. If `rendering` is set, a site's own page collection with a catch-all route now needs an entry in `rendering.collections`.

- [#196](https://github.com/cloudflare/nimbus/pull/196) [`2e200ce`](https://github.com/cloudflare/nimbus/commit/2e200ce500e487aad0e23a1c09a401d4f69f9db1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The starter registers a `search_documentation` WebMCP tool, backed by the site's Pagefind index.

- [#200](https://github.com/cloudflare/nimbus/pull/200) [`c17a945`](https://github.com/cloudflare/nimbus/commit/c17a945a811573731861e6cde132a56bddabecbc) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - On server output, a request-rendered page returns its Markdown when the request prefers `text/markdown`; the URL stays canonical and both forms send `Vary: Accept`.
  - The starter homepage renders on request when a collection already does under server output, so it negotiates too. All-build homepages remain prerendered in production.
  - Preserve owner static-header rules while adding discovery fields, and support prose request rendering and published Markdown negotiation through Astro adapters and standard HTTP on non-Cloudflare deployments.
  - Recreate the isolated browser-agent Pagefind instance after observable search failures and give accurate connection/reload guidance. Pagefind's swallowed index-chunk failures remain a documented upstream limitation.
  - Include a release-matched agent-interface guide in the framework package and point generated project instructions to it.

### Patch Changes

- [#201](https://github.com/cloudflare/nimbus/pull/201) [`7b8c3e8`](https://github.com/cloudflare/nimbus/commit/7b8c3e8575ef066548ea58b7a6fb0d136d11086b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - For methods that support request bodies, preserve JSON `null` in generated TypeScript and
  Python samples. They now send the same four-byte JSON payload as cURL instead of omitting it.
  Absent request bodies remain absent, and schema-derived examples and authored code samples
  keep their existing behavior.

- [#193](https://github.com/cloudflare/nimbus/pull/193) [`bcc1b1e`](https://github.com/cloudflare/nimbus/commit/bcc1b1ed9972de34ff60fa260b77d0cf7990be29) Thanks [@sansynx](https://github.com/sansynx)! - Keep synced tabs usable when browser storage writes fail because the storage quota is full.

- [#206](https://github.com/cloudflare/nimbus/pull/206) [`bcfe446`](https://github.com/cloudflare/nimbus/commit/bcfe4466a972784c1eaa2d74d52af7c6f419cbc8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The version picker keeps a reader on the same operation when its `operationId` changed between versions but its HTTP method and path shape did not (including a renamed path parameter). The pairing is order-independent and never guesses: anything ambiguous stays unmatched and goes to the version landing, as before.

## 0.16.0

### Minor Changes

- [#191](https://github.com/cloudflare/nimbus/pull/191) [`18b0005`](https://github.com/cloudflare/nimbus/commit/18b0005b4f0069f434a0b7f282148d2454666f20) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Generated API code samples show `<name>`, such as `<account_id>`, for a path parameter unless a value declared in its schema produces the generated value, instead of a guess such as `string`, `0`, or a made-up UUID. This holds for any schema shape, including `allOf`, unions, and `if`/`then`. Required query parameters and headers keep the generated value, guesses included; one with no schema, or whose generated value is an array or object, now shows `<name>` instead of its bare name. A parameter's own `example` or `examples` now wins over its schema, as OpenAPI specifies. Credential placeholders now say what goes there: `Bearer <token>`, `Basic <credentials>`, and the API key's name, such as `<X-API-Key>`. Placeholders render unencoded in every language, including names that URL encoding would change, such as `filter[name]`. Declared values, including ones that look like a placeholder, and request bodies are unchanged.

  Every authored `x-codeSamples` entry is now kept, including several with the same `lang`; previously only the first entry per language was shown. Each sample has an `id`, unique within the operation: the language for the first sample in that language, then `python-2`, `python-3`. A repeated label, or a missing one that falls back to `lang`, is numbered for display (`Python (2)`) in the picker and the Markdown version. To give each of them its own picker option, update the `api-code-rail` registry component with `nimbus-docs add api-code-rail`, choosing Overwrite for its two files; see the upgrade entry `api-code-sample-ids`. Without the update, a language's samples show one after another.

  Add `samples.keepGenerated` to `api` entries, so an operation with authored `x-codeSamples` can still show generated samples. Kept samples follow the authored ones, and an authored sample in the same language replaces the generated one. The default, `[]`, keeps today's behavior.

  ```ts
  api: [{ collection: "api", spec: "./src/api/openapi.yaml", samples: { keepGenerated: ["curl"] } }],
  ```

- [#190](https://github.com/cloudflare/nimbus/pull/190) [`9f54406`](https://github.com/cloudflare/nimbus/commit/9f5440652bce7612aee42521a5ff7c4c544b8f1a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - **Breaking:** API references no longer publish a page for each `components/schemas` entry. To keep schema pages, add `schemaPages: true` to the `api` entry; that restores today's output exactly.

  With schema pages off (the new default), schemas still shape operation pages, including the properties previewed under each union variant, but get no page, Markdown version, OG image, sitemap, search, or `llms.txt` entry, or citation coordinate. Union variants, discriminator mappings, and `map<Name>` types render as text. A citation in your content to a schema or schema field fails the build and names the setting. Schema names still claim their `schemas/<Name>` routes, so turning pages on can't collide with an operation. On a 400-operation slice of a large public spec, this cut output files by 60% and build time by more than half.

  `getApiPageProps` now throws for a coordinate that has no page, such as a schema with schema pages off or an `x-tagGroups` category, instead of returning the API root's URLs as if they were its own.

- [#181](https://github.com/cloudflare/nimbus/pull/181) [`71ff242`](https://github.com/cloudflare/nimbus/commit/71ff2424f441c3d8fc57d09d69949365de81ed38) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add `sidebar` to `api` entries, so large API references stop putting the whole navigation tree in every page. `"full"` (the default) keeps today's behavior. `"on-demand"` includes top-level items plus the current page's branch. A collapsed group opens in place and loads its rows from its own page, where the sidebar lists them open; a group without a page, such as an `x-tagGroups` category, loads them from the API overview. Without JavaScript, a collapsed group's label still links to its page. The mode is read from the `api` entry in the Nimbus config, including for sites that pass their entry to `apiCollection({ … })`.

  ```ts
  api: [{ collection: "api", spec: "./src/api/openapi.yaml", sidebar: "on-demand" }],
  ```

  `ApiNavItem` gains optional `deferred` and `childrenHref` fields. `@cloudflare/nimbus-docs/client` adds `initNavSidebar()`, and `@cloudflare/nimbus-docs/runtime` adds `navStateScript`, an inline script, and `navBuildId`, which a sidebar renders as `data-nb-nav-build`. Together they keep a sidebar's open groups, loaded rows, and scroll position from page to page for the session, restored before the page paints and without replaying animations. Cached rows are tied to the build that rendered the page, so rows cached before a deployment are never shown after it, including on client-side navigation. `apiCollection({ … })` warns when it sets a `sidebar` the config doesn't match.

  A tag's `x-displayName` now sets its label in the sidebar, page title, and breadcrumbs, while its `name` still decides its coordinate and route. This lets a spec group hundreds of flat tags under readable parents.

  Group pages now list their subsections (`ApiSectionPage.sections`), in HTML and Markdown, so every page stays reachable without the sidebar. The API overview no longer links an `x-tagGroups` category to itself: it lists the category's member sections instead. Both changes apply in every sidebar mode.

  Starter components: `ApiSidebarItem` renders a deferred group as a closed group with an empty panel, and `ApiLayout` mounts `initNavSidebar` and the restore script for both the desktop rail and the mobile drawer. The API sidebar now keeps the groups a reader opened and its scroll position from page to page in every mode, and no longer fades or replays group animations during navigation. The mobile drawer moved ahead of the desktop rail in `ApiLayout`, so one inline script restores both before the page paints. `ApiBody` lists a group page's subsections.

  Existing sites keep working unchanged with the default `sidebar: "full"`. `"on-demand"` needs the new API components: with older ones, the build fails and names the outdated files. Update them with `nimbus-docs add api-layout`, choosing Overwrite for `api-layout` and `api-sidebar`. `nimbus-docs add` now warns when the registry serves components from a different release than the project's `@cloudflare/nimbus-docs`.

- [#194](https://github.com/cloudflare/nimbus/pull/194) [`a14c58f`](https://github.com/cloudflare/nimbus/commit/a14c58f663475e003d7705fd096cc24defec4b2d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `nimbus/internal-link` follows redirects:

  - Links through a working redirect pass. Nimbus reads the build's `_redirects` and Astro's `redirects`; the new `redirectsFile` integration option adds a redirects file your deployment reads under another name. A redirect to a page that doesn't exist is still a broken link.
  - Redirects match the way your platform matches them: Netlify's rules with a `netlify.toml`, Cloudflare's otherwise.
  - New `nimbus/redirected-link` rule (off by default) reports links that go through a permanent redirect, with the URL to use instead.
  - Run `astro build` again after upgrading: `.nimbus/routes.json` has a new version.

### Patch Changes

- [#185](https://github.com/cloudflare/nimbus/pull/185) [`11e6d85`](https://github.com/cloudflare/nimbus/commit/11e6d8588dc197f701799c1859e7d3dc86d91b54) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Static API pages color their code samples again. `_nimbus/shiki.css` now defines every token class the pages use; it used to miss the classes only API samples used, so on a site with only API pages, every sample rendered without color.

- [#187](https://github.com/cloudflare/nimbus/pull/187) [`278a3ff`](https://github.com/cloudflare/nimbus/commit/278a3ffb96ced884c299fd02c92a605e136f4df5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `nimbus/internal-link` can now gate CI:

  - `.nimbus/routes.json` lists every file the build produced, so links to `/llms.txt`, feeds, `.md` alternates, and `public/` files no longer show as broken.
  - When the rule is on and `.nimbus/routes.json` is missing, isn't valid JSON, or was written by another version of Nimbus, `nimbus-docs lint` reports one error on that file and exits 1, instead of skipping the rule. When `astro build` starts, it deletes the previous build's file, or marks it incomplete if it can't be deleted, so lint never accepts it after a failed build. If the file can be neither deleted nor changed, the build fails until its permissions are fixed. Run `astro build` before `nimbus-docs lint`. `nimbus-docs check` is unchanged: a missing file is still a note there, not an error.
  - `nimbus-docs lint` exits 1 when `.nimbus/lint.json` is missing, instead of reporting a clean run with every rule off. Run `astro build` or `astro dev` first; they write the `rules` from your Astro config there. `--rule <code>` still runs that one rule without it.
  - A bare relative link such as `[CLI](cli)` now counts as a relative link, like `./cli`, instead of being looked up as `/cli`.
  - **Some lint runs that passed before now fail.** Links that include Astro's `base` (for example `/docs/guide` under `base: "/docs"`) used to pass, but Nimbus adds the base again when the page renders, so they lead to `/docs/docs/guide`, a 404. Lint now reports them and suggests the link without the base. To fix them, remove the base from the link. Write `ignore` patterns without the base too.

- [#183](https://github.com/cloudflare/nimbus/pull/183) [`e5fe9f3`](https://github.com/cloudflare/nimbus/commit/e5fe9f3e680cbf3128d2c9c2a1b38d4ced496dda) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Generated Markdown (`.md` pages and `llms-full.txt`) is built from the parsed MDX, so it keeps the structure the HTML page shows: code blocks and nested lists stay in their list items, components stay inside the list item, card, or blockquote that holds them, and nested components keep their own content.
  - Components without a Markdown renderer no longer leave raw tags.
  - Text MDX reads differently from Markdown, such as an indented line or an over-indented fence, is written so it reads the same.
  - `import` and `export` lines no longer appear in generated Markdown.

- [#186](https://github.com/cloudflare/nimbus/pull/186) [`aff3e9f`](https://github.com/cloudflare/nimbus/commit/aff3e9f05f90de4b1ff0b0015f61754173aed405) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A `markdown.componentMap` renderer's output goes into generated Markdown as written again (apart from surrounding whitespace), unless it uses another component, which still converts. In a table cell or a sentence, output with a line break or `|` is converted so the cell or sentence stays whole.
  - A page whose MDX can't be parsed for generated Markdown keeps its text there, with a warning, instead of failing the build.

- [#182](https://github.com/cloudflare/nimbus/pull/182) [`9d2051c`](https://github.com/cloudflare/nimbus/commit/9d2051c4fb44eb9e5e4eb87db8cd081834fe7635) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `outdated` and `diff` also compare `AGENT.md`, `CLAUDE.md`, and `tsconfig.json` with the upstream starter, so upgraded sites get guidance fixes. Files every site rewrites, such as `package.json`, are never compared.
  - `diff <file> --apply` records the tag it took the file from in `nimbus.json` (`templatesTagByFile`), so the file no longer shows as a hand-merge after the next upstream change.
  - Each command rejects flags it doesn't read. Before, `outdated --cwd site` ignored `--cwd` and checked the current directory. Scripts that pass an ignored flag now exit 1.
  - `check` and `add adapter-cloudflare` use `@astrojs/cloudflare@~14.3.0`. pnpm saved the old `>=14.3.0 <14.4.0` as `^14.3.x`, which allows 14.4.
  - `add` and `init` print plain lines without a terminal, instead of spinner escapes.
  - A duplicate page or unknown MDX component fails the build without a stack trace.

## 0.15.2

### Patch Changes

- [#179](https://github.com/cloudflare/nimbus/pull/179) [`8ded65b`](https://github.com/cloudflare/nimbus/commit/8ded65ba3eba209b2834ef008a5c855b4ca6f16c) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `migrate` refuses to record a reviewed version when the project's `@cloudflare/nimbus-docs` isn't installed, and says to install dependencies. Before, `npx @cloudflare/nimbus-docs migrate --yes` in a fresh clone recorded the latest release while the lockfile installed an older one, and the build then failed with advice that failed too.
  - When `nimbus.json` records a version newer than the installed one, the build error says to install dependencies or upgrade, with the command, instead of suggesting `migrate`.
  - `migrate --dry-run --diff` with nothing pending prints the same result and next step as `migrate --dry-run`, instead of nothing.
  - Before the first install, `check` reports one "Dependencies aren't installed" error with the install command, instead of offering to install pagefind and wrangler one at a time or reporting a TypeScript error. The command follows the site's `packageManager`, lockfile, or `pnpm-workspace.yaml` / `.yarnrc.yml`, not the tool that ran the CLI, so a pnpm site checked with `npx` is told `pnpm install`.
  - After `check --fix` without a terminal, the footer names `check --fix --yes` for skipped installs, and says a value such as `site` needs editing by hand or an interactive terminal. Before, it only said to rerun `check --fix` "in a terminal", even for installs.
  - `check --help` gives the same stop rule as the starter's `AGENT.md`.
  - The `nimbus/request-rendering-build-required` note no longer claims a build resolves it. `check` doesn't verify request-rendered pages; a passing production build is the gate.
  - Under `trailingSlash: "always"` with `build.format: "file"`, canonical and `og:url` URLs keep the trailing slash, so they match page links and the sitemap.
  - `<PackageManagers type="exec">` runs the project's installed CLI with every package manager: `pnpm nimbus-docs` and `yarn nimbus-docs` for a scoped package, instead of `pnpm @cloudflare/nimbus-docs`.
  - The starter fixes search on sites whose `base` has no trailing slash, such as `base: "/docs"`. Existing sites: run `npx @cloudflare/nimbus-docs outdated`, then `diff src/components/ui/search/providers/pagefind.ts --apply`.

## 0.15.1

### Patch Changes

- [#177](https://github.com/cloudflare/nimbus/pull/177) [`adb8efe`](https://github.com/cloudflare/nimbus/commit/adb8efe86094b0a8b7f00df1805edc3e2a8b04d5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add the `copy-prompt` registry component. Run `nimbus-docs add copy-prompt` to install `CopyPrompt`, a one-line prompt with a **Copy prompt** button for readers to paste into an AI coding agent. New sites don't include it by default.

- [#171](https://github.com/cloudflare/nimbus/pull/171) [`41376dd`](https://github.com/cloudflare/nimbus/commit/41376dd5bf85355170ee2591b70beca6d7a3d228) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix upgrade checks and CLI guidance.

  **Behavior changes**

  - `nimbus-docs check` warns about the placeholder `site` instead of exiting `1`, matching the build. A CI job that relied on `check` failing for an unset `site` needs its own check.
  - `migrate --dry-run` and `migrate --json` report `passed` and exit `0` when no migrations or required reviews remain and a baseline is recorded, including when no entries fall between the recorded and installed versions.

  **Upgrades**

  - Sites upgrading from before 0.13.0 with a custom loader on a collection Nimbus indexes now see the 0.13.0 `withNimbusMarkdown()` requirement in `migrate` and `outdated`.
  - `outdated --json` adds `summary.requiredPackageApis`, the required subset of `summary.packageApis`, and a `warnings` array. It warns when the compared starter needs a newer package than the project has, which also blocks `diff --apply`.
  - `outdated` and `migrate` use the same terms: migrations and upgrade reviews. `migrate` prints each outcome once, and declining its record prompt says how to record the baseline later.

  **CLI**

  - Upgrade and migrate hints, and the build errors that point at `migrate` or `init`, print a runnable command instead of a raw Node path or a bare `nimbus-docs`. pnpm and Yarn projects that declare the package get the local bin, such as `pnpm nimbus-docs migrate`. With `--cwd`, the command runs from the current directory and pins the project's Nimbus version, such as `npx @cloudflare/nimbus-docs@0.15.1 migrate --cwd 'site' --yes`.
  - After `check --fix` without a terminal, the hint says what the remaining fixes need: a terminal for prompts, or `--yes` for installs.
  - `check` lists what it skipped when the `api` config or the rendering policy isn't a plain literal, or when `src/content.config.ts` is missing.
  - `lint --help` lists the lint rules and the `--color` and `--no-color` flags.
  - `add` suggests registering only the component you asked for in `src/components.ts`, not its dependencies.

  **Cloudflare**

  - `add adapter-cloudflare` installs `@astrojs/cloudflare` 14.3, which fixes a crash on the first `astro dev` with a cold cache ("Dev server process exited before becoming ready"). Existing sites can upgrade with `pnpm add @astrojs/cloudflare@~14.3.0`.
  - `add adapter-cloudflare` names the policy it adds: `rendering: { default: "request" }`, which renders every collection on request. To render only API pages on request, set that policy before running the installer, which keeps an existing policy.

- [#178](https://github.com/cloudflare/nimbus/pull/178) [`fd53431`](https://github.com/cloudflare/nimbus/commit/fd5343134338ddd632a36febce6a7a14772f8ea0) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - **Behavior changes**

  - The duplicate-route check uses a page's frontmatter `slug`, so `a.mdx` with `slug: b` next to `b.mdx` now fails the build, as other duplicate routes do. Before, the collision went unreported and Astro served one of the two pages.
  - `withBase("/", base)` returns the base without a trailing slash, such as `/docs`, when page URLs have none: under `trailingSlash: "never"`, or `build.format: "file"` with `"ignore"`. Code that appends to the result or compares it with `/docs/` needs updating.

  **`check` and `init`**

  - `check` warns when an installed Astro adapter is outside the range Nimbus supports, such as `@astrojs/cloudflare` 14.1, with the command that installs a supported version. It doesn't change the version itself.
  - On a PR preview, `check` says which release to pass to `migrate --from` once you install a release, instead of repeating "run a build, then check again".
  - `init --force` rebuilds only the component and install records. It keeps the rest of a valid `nimbus.json`: the reviewed baseline, the starter version and variant, a preview's record, and the server-output opt-in. Before, it reset them, which brought back the "no reviewed upgrade baseline" build failure.

  **`build.format: "file"` and `base`**

  - With `build.format: "file"`, canonical URLs and `og:url` no longer end in `.html`, pages get previous and next links, the sidebar marks the current page, and breadcrumbs show page titles instead of "Welcome.Html".
  - With a `base` and no trailing slashes, the home link, "Home" breadcrumb, and 404 page link to `/docs`, matching the home page's canonical URL, instead of `/docs/`.

  **Routes and Markdown**

  - In per-page `.md` files and `llms-full.txt`, a code block in a nested list item stays in the item, so the text after it no longer turns into code, and a code block in a numbered item no longer splits the list.
  - The version switcher and missing-page redirects find pages in folders with dots, such as `1.2.3/`, without a `slug`, and section index pages such as `guides/index.mdx`. A `previousSlug` written as a file path, such as `guides/index`, names the section's page.

- [#172](https://github.com/cloudflare/nimbus/pull/172) [`6637381`](https://github.com/cloudflare/nimbus/commit/6637381ee43a39672fadc040dbe33aecf637393d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Make generated links, the sitemap, and Markdown output follow the site config.

  **Behavior changes**

  - Under the default `trailingSlash: "ignore"`, `api.ref` citation links now end in `/`, like sidebar links and the canonical URL, in pages, per-page `.md` files, and `llms-full.txt`.
  - With `trailingSlash: "ignore"` and `build.format: "file"` or `"preserve"`, generated links no longer end in `/`, so they reach the pages Astro builds.

  **Links, sitemap, and routes**

  - Sidebar, navigation, breadcrumb, pagination, and citation links, and the API reference's sidebar, breadcrumbs, and type links, follow Astro's `trailingSlash` and `build.format`. Under `"never"` they drop the slash, and API links no longer 404 under `"always"` or `"never"`. With the default `build.format`, they match the canonical URL.
  - `noindex: true` pages are left out of the sitemap on sites without `base`, as they already were with `base`.
  - The docs schema accepts Astro's `slug` frontmatter field, so a page in a `1.2.3/` folder can keep its dots: `slug: 1.2.3/setup` serves it at `/1.2.3/setup/`. The version switcher and missing-page redirects use the `slug` too.
  - API pages no longer return 500 ("missing prepared page data") in `astro dev` after the Astro config switches to server output while the dev server is running, for example after `add adapter-cloudflare`.

  **Generated Markdown**

  - Per-page `.md` files and `llms-full.txt` keep the indentation of code blocks in MDX pages, so YAML and Python keep their meaning. Code inside `<Aside>` gets the `> ` prefix on every line.
  - A citation inside a longer fence, such as a ```` fence that shows a ``example, stays literal, as does one in a fence opened on a list-item line (`-``yaml`). That fence also stays inside its list item in the Markdown output.
  - `<PackageManagers>` Markdown includes the package for every `type` and matches the HTML commands. `type="dlx" pkg="@cloudflare/nimbus-docs" args="list"` now renders `npx @cloudflare/nimbus-docs list` instead of `npx list`.

- [#170](https://github.com/cloudflare/nimbus/pull/170) [`ae346f0`](https://github.com/cloudflare/nimbus/commit/ae346f060e98db1320352703998fbdfd10eb8dcb) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Prerelease versions, such as the PR previews published to pkg.pr.new, select the upgrade entries of the release they preview. Two prereleases of the same release no longer count as newer than each other, so recording one and installing another doesn't fail the build.

## 0.15.0

### Minor Changes

- [#162](https://github.com/cloudflare/nimbus/pull/162) [`982a47d`](https://github.com/cloudflare/nimbus/commit/982a47ddbc23d899e71770804c3facf757ae15a4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Register API collections from the Nimbus config. `apiCollection()` now takes no arguments and reads the `api` entry whose `collection` matches its key in `src/content.config.ts`, so each spec is declared once, in the inline Nimbus config in `astro.config.ts`:

  ```ts
  // astro.config.ts
  const nimbusConfig = defineNimbusConfig({
    site: "https://example.com",
    title: "Example",
    api: [{ collection: "api", spec: "./src/api/openapi.yaml" }],
  });

  // src/content.config.ts
  export const collections = {
    docs: defineCollection(docsCollection()),
    api: defineCollection(apiCollection()),
  };
  ```

  The `api-reference` recipe now uses this shape and no longer creates `nimbus.config.ts`, so `nimbus-docs check` validates the whole config statically and `add adapter-cloudflare` edits `rendering` in place.

  A collection key with no `api` entry fails content sync, and an `api` entry without an `apiCollection()` under its key fails the build, including a key registered with another loader. Both messages name the Nimbus config and `src/content.config.ts`, and `nimbus-docs check` reports the same mismatches without building.

  `apiCollection(options)` and `@cloudflare/nimbus-docs/config` are unchanged, and sites built by earlier versions of the recipe keep building with no changes. **Upgrade note:** in `astro dev`, that shape silently ignores edits to the `api` entry in `nimbus.config.ts` until a manual restart. To pick up edits automatically, move the Nimbus config back into `astro.config.ts`, delete the lookup in `src/content.config.ts`, and register the collection with `apiCollection()`. `nimbus-docs upgrade` lists these steps.

  Also fixes `astro dev` after an `astro.config.*` edit, for every site: collections are re-synced when Astro restarts the dev server, so docs pages keep their partial headings and Markdown routes and `llms.txt` keep working, instead of losing prepared data until a manual restart. Spec edits keep re-indexing API pages after that restart.

- [#165](https://github.com/cloudflare/nimbus/pull/165) [`05efc7a`](https://github.com/cloudflare/nimbus/commit/05efc7ab365d2c3bec3f5fb457110e64a739e093) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Keep more of the OpenAPI document in API reference pages and their Markdown versions:

  - **Request body `required` and `description`.** `ApiOperationPage` gains `bodyRequired`, `bodyDescription`, and `bodyDescriptionHtml`, read from the operation's Request Body Object. Each is present only when the spec states it.
  - **Every response media type.** The primary media type is chosen exactly as before and is now exposed as `ApiResponseView.mediaType`. Each other media type is listed in `ApiResponseView.additionalMedia` (`ApiResponseMediaView`: `mediaType`, `anchor`, `fields`, and optional `truncated`, `union`, and `example`), with fields citable at `<operation>.response.<status>.<media-token>.<field>`. The build no longer warns that it renders only the first media type. A media type whose coordinate token would clash, with a sibling media type (such as `application/vnd.a+json` beside `application/vnd.a-json`) or with a field of the primary body (a property named `text-csv` beside `text/csv`), no longer fails the build, for responses or request bodies: it gets a short hash suffix instead. Media types that don't clash keep their existing coordinates.
  - **Readable union branch labels.** A `oneOf`/`anyOf` branch without a `$ref` is labeled by its `title`, then by the type of its folded `allOf`, then by the type of its `enum`/`const` values, then `object` when it has properties, and otherwise `Option N`. Branches are never labeled `unknown`. Field types are unchanged.

  The generated Markdown shows the body's required flag and description, one labeled body per response media type, and the new branch labels. All changes are additive, and `apiSchemaVersion` stays `1`. Pages whose spec uses none of these constructs render the same HTML and Markdown as before.

- [#164](https://github.com/cloudflare/nimbus/pull/164) [`b8f4d05`](https://github.com/cloudflare/nimbus/commit/b8f4d05b90e208c841d8cbd62d927985695e301b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Return each page's URLs from the page helpers, build OG cards from one path function, and reduce the `llms.txt` routes to one factory call each.

  - `getDocsPage`, `getCollectionPage`, `getDocsPageProps`, and `getCollectionPageProps` now return `markdownUrl`, `sourceUrl`, and `ogImageUrl` alongside `entry`, `Content`, and `headings`. `IndexedEntry` gains `ogImageUrl`. All three are site-relative with no base path and come from the same function, so a page route no longer builds them by hand:

    ```astro
    const { entry, Content, headings, markdownUrl, ogImageUrl } = page;
    const socialImage = entry.data.socialImage ?? ogImageUrl;
    ```

  - `getOgImagePages()` from `@cloudflare/nimbus-docs/runtime` returns the `pages` map for astro-og-canvas's `OGImageRoute`, one entry per indexed page, keyed so each card is written at the page's `ogImageUrl`. `ogImageUrl` is `/og/<page>.png`, derived from the page's route, the same rule the `api-reference` recipe uses. This fixes broken OG cards: collection and version root pages, such as `/blog/`, linked to `/og/blog/index.png` while the card was written at `/og/blog.png`, and IDs containing a dot, such as `v1.2/guide` or the webhook `payment.succeeded`, had their card name cut at the last dot, so several pages shared one card. noindex pages linked to `/og/<id>.png`, but the old OG route skipped them and never wrote that card. Root pages, dotted IDs, and noindex pages now link to cards that exist.
  - `llmsRoute()`, `llmsFullRoute()`, and `llmsSectionRoute()` from `@cloudflare/nimbus-docs/agent-endpoints` return the `{ GET }` behind `src/pages/llms.txt.ts` and `llms-full.txt.ts`, and the `{ GET, getStaticPaths }` behind `src/pages/[section]/llms.txt.ts`. Each `GET` returns 404 for a missing or unknown index and, on request, a 500 without details when the index can't be read, as the starter's routes did:

    ```ts
    // src/pages/[section]/llms.txt.ts
    import { llmsSectionRoute } from "@cloudflare/nimbus-docs/agent-endpoints";

    export const prerender = true;
    export const { GET, getStaticPaths } = llmsSectionRoute();
    ```

  - The build now warns about every baked Markdown page and every `llms.txt` index that no prerendered route generated, and names the route that serves it. This catches a shared Markdown route that re-exports `markdownRoute()` from another module and is rendered on request. Sites that serve these pages on request on purpose can ignore the warning.

  Hand-built URLs, existing OG routes, and existing `llms.txt` routes keep building with unchanged output. The `page-urls-and-llms-routes` upgrade entry lists the lines each route can drop.

- [#161](https://github.com/cloudflare/nimbus/pull/161) [`b45ca22`](https://github.com/cloudflare/nimbus/commit/b45ca22fc603b96beddc7ff9114d0cfba1f7d84f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Serve the Markdown and source versions of every collection from two route files. `markdownRoute()` and `markdownSourceRoute()` from `@cloudflare/nimbus-docs/agent-endpoints` return `{ GET, getStaticPaths }`:

  ```ts
  // src/pages/[...slug]/index.md.ts
  import { markdownRoute } from "@cloudflare/nimbus-docs/agent-endpoints";

  export const prerender = true;
  export const { GET, getStaticPaths } = markdownRoute();
  ```

  - One shared route serves every collection's `/<page>/index.md`, including docs versions and API reference pages. `markdownSourceRoute()` serves `/<page>/index.mdx` for every authored page. Collections added later need no new route files.
  - A more specific route file, such as `src/pages/changelog/[...slug]/index.md.ts`, takes over its collection. The shared route skips every URL that route matches, so Astro reports no route conflicts. If the more specific route doesn't generate every page it matches, the build warns and names the missing paths, or fails when `prerenderConflictBehavior` is `"error"`.
  - The shared routes must be prerendered. The build fails if a route using `markdownRoute()` or `markdownSourceRoute()` is rendered on request.
  - API pages now have baked Markdown assets, so `getMarkdownStaticPaths({ collection: "<api>" })` returns their entries. Hidden API versions are excluded, like hidden docs versions.

  Existing per-collection routes keep working and need no change. Sites that delete the `api-reference` recipe's `src/pages/<api>/[...slug]/index.md.ts` no longer publish Markdown for hidden API versions. The `shared-markdown-routes` upgrade entry explains how to remove unmodified per-collection routes.

### Patch Changes

- [#164](https://github.com/cloudflare/nimbus/pull/164) [`c26b52b`](https://github.com/cloudflare/nimbus/commit/c26b52bb47ebf6590bbecb810354c702b6deb8f5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Support dotted version slugs such as `v1.2`. Links to a dotted version root now keep their trailing slash (`/v1.2/`, not `/v1.2`) in the sidebar, breadcrumbs, version picker, alternate links, and `IndexedEntry.url`; before, the last segment was read as a file extension. `src/content.config.ts` keys such as `"docs-v1.2"` are now recognized, so Nimbus no longer warns that collections can't be identified statically and keeps its collection checks on.

- [#167](https://github.com/cloudflare/nimbus/pull/167) [`2223c45`](https://github.com/cloudflare/nimbus/commit/2223c458917e5fcbdd3f4b8e2382d1ff22e1df36) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Keep builds running when an upgrade range contains only optional guidance, while surfacing those entries in the build log and upgrade commands.

- [#166](https://github.com/cloudflare/nimbus/pull/166) [`9eef696`](https://github.com/cloudflare/nimbus/commit/9eef696ec6c4b0d4afcda983eb2e9080bfd90019) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - When GitHub refuses the template lookup (or rejects the token) in `nimbus-docs outdated` or `diff`, the error now explains how to fix it: set `GIGET_AUTH` to a GitHub token, or skip the lookup with `--to` or `--template-dir`. It also says when GitHub's rate limit resets, or quotes GitHub's reason. The CLI help now mentions `GIGET_AUTH`.

## 0.14.2

### Patch Changes

- [#160](https://github.com/cloudflare/nimbus/pull/160) [`08b963b`](https://github.com/cloudflare/nimbus/commit/08b963b1f0ce9e0243713a35d37df5f08b0c918f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Prose `api.ref:` citations now resolve correctly in HTML output:

  - They include the site's base path. On a site with `base: "/docs"`, `[change status](api.ref:api:changeWidgetStatus)` now links to `/docs/api/...` instead of `/api/...`, matching the Markdown alternate and `llms-full.txt`.
  - Citations in `.md` pages now resolve. Previously they rendered as raw `api.ref:` links; only `.mdx` pages were resolved.
  - Citations resolve when the project directory is reached through a symlink.

- [#157](https://github.com/cloudflare/nimbus/pull/157) [`cde0751`](https://github.com/cloudflare/nimbus/commit/cde0751aae4002677c995d137c4f74d20e1e8595) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Render authored OpenAPI request examples as selectable examples in API reference pages and generated Markdown.

- [#158](https://github.com/cloudflare/nimbus/pull/158) [`9f024b0`](https://github.com/cloudflare/nimbus/commit/9f024b00bd26bdc412557284d31cfb3260d19718) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Reduce static API reference build memory by storing lightweight collection entries and projecting complete pages during prerendering. Server output continues to use prepared entries so requests do not parse OpenAPI specifications. Keep build-only Markdown parsing out of generated server bundles.

## 0.14.1

### Patch Changes

- [#151](https://github.com/cloudflare/nimbus/pull/151) [`22ae398`](https://github.com/cloudflare/nimbus/commit/22ae398f5c5e7dba1b0e97ba392d716528765987) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix native admonition parsing after astral Unicode characters.

- [#148](https://github.com/cloudflare/nimbus/pull/148) [`dc9e3ff`](https://github.com/cloudflare/nimbus/commit/dc9e3ffb6dd872345b3dd1db40c7b8c826004100) Thanks [@sansynx](https://github.com/sansynx)! - Run the Pagefind indexing step on Windows instead of failing to launch the
  project command shim.

## 0.14.0

### Minor Changes

- [#129](https://github.com/cloudflare/nimbus/pull/129) [`3fd7d15`](https://github.com/cloudflare/nimbus/commit/3fd7d15581feedf1799735b3c71d54ee394b88d1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add a versioned breaking-change manifest, explicit reviewed upgrade baselines, agent-readable migration plans, shared `check` and `outdated` diagnostics, safe starter drift updates, starter agent upgrade guidance, and automatic migration guidance during Astro configuration.

- [#142](https://github.com/cloudflare/nimbus/pull/142) [`5343933`](https://github.com/cloudflare/nimbus/commit/53439333949669b03cf9d66df0ee2bb0a2b0e636) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - **Breaking:** API coordinate manifests now use the compact v2 format exclusively.
  The existing `getCoordinatesManifest()` helper emits it by default; the endpoint,
  citation syntax, page URLs and anchors are unchanged. Repeated page URLs are stored
  once per namespace in a single JSON file. There is no additional helper or setting.

  Upgrade publishers and consuming sites together, rebuild publishers, and refresh
  checked-in manifests before rebuilding consumers. Old readers cannot consume v2,
  and new readers no longer consume v1. Stage both sides before switching live sites
  if uninterrupted citations are required. Local v1 references fail with rebuild
  guidance; remote v1 references warn and are skipped.

  Custom `CoordinatesManifest` readers must use collection `pages` and `versions`
  page groups instead of the old flat `entries`. Each group has a literal `url` and
  coordinate-keyed fragments: `null` means no fragment, `0` means the coordinate
  itself, and a string is the exact fragment. Do not relabel old JSON as v2.

  The linked upgrade-manifest entry includes rollout, verification and rollback
  guidance. This changes citation transport, not Astro's content store or SSR behavior.

- [#139](https://github.com/cloudflare/nimbus/pull/139) [`ea8cd46`](https://github.com/cloudflare/nimbus/commit/ea8cd46ae8f3a607881f7b744f1a604305e59980) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Render MDX admonitions with Sätteri's native directive parser, preserving nested
  content, code examples, plain titles, aliases, and scoped opt-outs. Use
  `markdown.mdastPlugins` and `markdown.hastPlugins` for native extensions.
  Explicit incompatible processors must disable Nimbus admonitions, while Astro
  MDX options continue to pass through unchanged. Native admonitions now apply to
  `.mdx` only; review existing admonition directives in `.md` files. Astro 7.2.6
  or newer is required.

### Patch Changes

- [#122](https://github.com/cloudflare/nimbus/pull/122) [`4b51ebb`](https://github.com/cloudflare/nimbus/commit/4b51ebbab227449e271bbe5a627ecd796c1c9e02) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Allow user-owned Astro pages and scaffolded Markdown and `llms.txt` endpoints to use native rendering semantics while retaining entrypoint-aware checks for active Nimbus contracts and composing with unrelated integration routes. These dynamic endpoints now resolve their payloads when rendered on request. Endpoint helpers now live at `@cloudflare/nimbus-docs/agent-endpoints`; the existing `@cloudflare/nimbus-docs/publication` entrypoint remains supported. Sub-path sitemaps now list the deployment root once.

- [#138](https://github.com/cloudflare/nimbus/pull/138) [`3f7c16a`](https://github.com/cloudflare/nimbus/commit/3f7c16a45b3178c1fbd66e09a0c4375e690feec9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Preserve authored root-relative links and unrelated source across Markdown and
  MDX, including HTML containers, fenced examples, Unicode, and CRLF. Keep plain
  Markdown unchanged when generating Markdown and agent endpoint output.

- [#137](https://github.com/cloudflare/nimbus/pull/137) [`728e753`](https://github.com/cloudflare/nimbus/commit/728e7536600e3e46f5ac9541291c70204f6d2d84) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Update generated projects to Astro 7.2.8 and align the Node adapter with Astro's updated runtime API.

## 0.13.1

### Patch Changes

- [#110](https://github.com/cloudflare/nimbus/pull/110) [`e6fb2b1`](https://github.com/cloudflare/nimbus/commit/e6fb2b15c2f2a2227276fcc61baa71d21cc5d3fb) Thanks [@sansynx](https://github.com/sansynx)! - Reject registry install paths that resolve outside src through symbolic links.

- [#109](https://github.com/cloudflare/nimbus/pull/109) [`f4d0d78`](https://github.com/cloudflare/nimbus/commit/f4d0d7879a6b3564147efbed810ea56dce0c7ec9) Thanks [@sansynx](https://github.com/sansynx)! - Preserve casing in static page routes during duplicate-route checks.

- [#119](https://github.com/cloudflare/nimbus/pull/119) [`bd179bb`](https://github.com/cloudflare/nimbus/commit/bd179bbe65f1c09d4375ce189865fdee90d543d7) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Index API response coordinates for direct citations, and keep scaffold progress readable in non-interactive terminals. Emit canonical trailing slashes for API navigation links.

## 0.13.0

### Minor Changes

- [#114](https://github.com/cloudflare/nimbus/pull/114) [`3c0d794`](https://github.com/cloudflare/nimbus/commit/3c0d7940e50792acc6b1781e0c099026d60dbf1d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Generate deterministic Markdown versions for every public page, prepared MDX source versions for authored pages, `llms.txt` indexes, `llms-full.txt`, and merged partial headings at build time. Request-rendered pages now consume compact prepared heading data, and custom component transforms and partial resolvers are configured through `markdown.componentMap` and `markdown.partialResolver`. Worker bundles no longer include partial-expansion parsers. Calls to `renderEntryAsMarkdown` or `getEntryMarkdown` that still pass `<Render>` partials now fail instead of attempting runtime expansion; migrate custom Markdown routes to the prepared helpers exported by `@cloudflare/nimbus-docs/build`.

  Rename prepared publication APIs without compatibility aliases: `TwinSurface` becomes `PreparedMarkdownSurface`, `PreparedTwin*` becomes `PreparedMarkdown*`, `PreparedCorpus*` becomes `PreparedLlms*`, `getPreparedTwin*` becomes `getPreparedMarkdown*`, `getPreparedCorpus*` becomes `getPreparedLlms*`, and `renderCorpusMarkdown` becomes `renderLlmsFullMarkdown`. Move integration customization from `twins.componentMap` and `twins.partialResolver` to `markdown.componentMap` and `markdown.partialResolver`.

  Keep framework assets, metadata, starter navigation, and generated API links inside Astro's configured deployment base path. Replace the removed `withBaseRoute` runtime export with `withBase`; site-relative inputs to `withBase` must be logical, unbased paths.

  Keep generated `.nimbus` build data out of source control, deduplicate sitemap roots on subpath deployments, and advertise prepared MDX source responses as `text/mdx` consistently across static and request rendering.

## 0.12.0

### Minor Changes

- [#93](https://github.com/cloudflare/nimbus/pull/93) [`43c161a`](https://github.com/cloudflare/nimbus/commit/43c161a993385c9fd121c2732b0fa37a6d74175d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add first-party OpenAPI reference support to Nimbus.

  - Configure local or inline OpenAPI specs as routed, version-aware collections with operations, schemas, tags, webhooks, generated samples, and every declared request-body media type.
  - Install an editable `api-layout` UI that shares Nimbus's docs shell, navigation, breadcrumbs, banners, mobile behavior, and deep-linkable field and code-sample controls. The copied `ApiFieldList` field iterator is explicitly typed so the scaffolded UI type-checks cleanly under a consumer's strict TypeScript.
  - Publish per-page Markdown, agent indexes, corpus entries, coordinate manifests, and `api.ref:` citations across local and cross-site documentation.
  - Harden generated-consumer delivery with exact registry dependencies, working pnpm installs from scaffold roots, and base-aware canonical, Markdown, sitemap, and agent URLs through the new public `withBase` helper.
  - Control how operation pages are addressed, and stay resilient to messy specs. By default, operations that lack a usable `operationId` no longer abort the build — they warn and fall back to a path-derived coordinate, so real-world specs (e.g. Cloudflare's `brand-protection` operations) build; set `api[].requireOperationId: true` on specs you own to keep that fatal, while route-hostile paths and coordinate collisions stay fatal regardless. For readable, path-derived URLs, opt into the `resource-action-v1` route convention: set `api[].routes: { convention: "resource-action-v1" }` (per version in a family) to derive slugs like `charges/list` from an operation's method and path, decoupled from `operationId` so route-hostile identifiers no longer poison URLs. Trim shared bases with `stripPathPrefixes` (e.g. `["/v1"]`), pin individual pages with an `operations` (`operationId` → slug) map, and inspect how each slug resolved (`override` / `derived` / `fallback`) via the new `getApiRouteProvenance` export. Derivation collisions, reserved-route segments, unused overrides, cross-version slug drift, and unknown config keys (e.g. a `stripPrefixes` typo for `stripPathPrefixes`) are reported with pointed messages; the default (no `routes`) keeps the legacy `operationId` slugs unchanged.

- [#104](https://github.com/cloudflare/nimbus/pull/104) [`79d6430`](https://github.com/cloudflare/nimbus/commit/79d6430fd96d0446a27f3c32375fe3f8ddce7c1a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add server-output support and the `@cloudflare/nimbus-docs/adapters` export.

  Nimbus can now target on-request (server) output in addition to static. A new `@cloudflare/nimbus-docs/adapters` public export ships the adapter recipes plus the shared `astro.config` and `wrangler.jsonc` emitters, and two new CLI verbs opt an existing site in: `nimbus-docs add server-output --adapter <vercel|node|netlify|cloudflare>` (alias `nimbus-docs add adapter-<id>`). The installer rewrites `astro.config` at the `// nimbus:adapter` marker and, for Cloudflare, creates a server `wrangler.jsonc` or replaces an exact Nimbus static config. Cloudflare installs add request rendering when the active Nimbus config has no explicit rendering policy; explicit or ambiguous policies are preserved and receive an agent-ready handoff. Adapter dependencies are saved at their exact resolved versions so subsequent runs accept the installed declaration. Custom and alternate Wrangler configs are preserved with manual adaptation instructions.

  Withdraw the `gated` config option because it did not hold as a confidentiality boundary. Existing `gated` config now fails with a migration error; to keep a page out of the build, move the page out of a routed content collection.

  Fix env preflight precedence and parsing to match Vite, including empty shell overrides, last-wins `.env*` files, and inline dotenv comments. Adapter dependency validation now resolves pnpm catalog declarations, and compatibility warnings reflect the versions installed by the command.

  Fix `NimbusHead` URLs for sub-path deployments by applying Astro's configured base to sitemap, LLM index, social image, JSON-LD, canonical, and version-alternate URLs. Root deployments and already-based paths are unchanged.

  Keep registry component render counters compatible with adapter-defined `Astro.locals` types, including Cloudflare server output.

- [#104](https://github.com/cloudflare/nimbus/pull/104) [`862df4a`](https://github.com/cloudflare/nimbus/commit/862df4ac2786fbc46e0e40a5517c27f4dc39e8da) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add Cloudflare request rendering for canonical content collections.

  Nimbus now supports collection-level build and request rendering policies with validated defaults and per-collection overrides. Request-rendered prose and API routes use response-aware page helpers, prepared API models, request-safe partial headings, 404 responses, and build-derived syntax-highlighting assets without shipping source OpenAPI specs to Workers. Cloudflare server scaffolds enable request rendering by default, and generated pnpm configuration installs Satteri's WASI fallback alongside the current architecture.

  Preserve sitemap, Pagefind, Markdown, and agent-index discovery for request-rendered routes. Pin the tested sitemap integration, clean up synthetic Pagefind staging files transactionally, and generate cross-collection Open Graph images in new starters.

### Patch Changes

- [#99](https://github.com/cloudflare/nimbus/pull/99) [`2965d9f`](https://github.com/cloudflare/nimbus/commit/2965d9ff95bc06a90dee6eaf1e7cc7383fee36e1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Honor `noindex: true` on machine discovery surfaces. `noindex` pages now drop out of `/llms.txt`, per-section `llms.txt`, and the `/llms-full.txt` corpus (matching on-site search, which already excluded them) while staying directly addressable and navigable. A single exported `isDiscoverable` predicate defines the contract for custom index/corpus routes.
  - Pin `@vercel/detect-agent` to `1.2.3`, the last release published with npm provenance. Versions `1.2.4`/`1.2.5` dropped provenance, tripping pnpm's `ERR_PNPM_TRUST_DOWNGRADE` and blocking lockfile updates. Pinning holds at the attested artifact until upstream restores provenance.
  - Fix navigation for pages under CJK (percent-encoded) paths. Route matching now decodes percent-encoded request paths (`toRouteKey`), so active sidebar state, breadcrumbs, and prev/next resolve correctly instead of falling back to a URL-encoded trail; the breadcrumb URL fallback also decodes segment labels.

## 0.11.0

### Minor Changes

- [#86](https://github.com/cloudflare/nimbus/pull/86) [`b4b0dc3`](https://github.com/cloudflare/nimbus/commit/b4b0dc3b8746bd148b82eca458fbc5a1f500acd7) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `makeDisclosure` now marks closed content `inert` so collapsed regions leave the tab order, keeping keyboard focus out of hidden disclosure panels. Add a `manageInert` option (default `true`) to opt out for consumers that manage their own focus.

- [#90](https://github.com/cloudflare/nimbus/pull/90) [`74702e0`](https://github.com/cloudflare/nimbus/commit/74702e07d1e74f9fa2f10a2d89b030801845567c) Thanks [@mvvmm](https://github.com/mvvmm)! - `getDocsStaticPaths` and `getCollectionStaticPaths` now include a `cacheKey` (derived from the entry's `digest`) on each returned path. This enables Astro's experimental incremental build cache to skip re-rendering unchanged pages. No-op when `experimental.incrementalBuild` is not enabled in `astro.config.ts`.

### Patch Changes

- [#95](https://github.com/cloudflare/nimbus/pull/95) [`79a8448`](https://github.com/cloudflare/nimbus/commit/79a8448e991dff458a3658aa91137ce62b0cfc8b) Thanks [@mvvmm](https://github.com/mvvmm)! - Bump `nanoid` to 3.3.18 to resolve GHSA-2v37-7h3g-55p8 (CVE-2026-67213): custom generators can loop indefinitely when size is zero.

## 0.10.0

### Minor Changes

- [#71](https://github.com/cloudflare/nimbus/pull/71) [`e5d74f9`](https://github.com/cloudflare/nimbus/commit/e5d74f9d8452caa0c8ae6b02b61c8e83ff3c9f1f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Enable MDX optimization by default to reduce large-site build memory usage. Sites can opt out with `mdx: { optimize: false }`.

  Verified the generated starter with optimization on and with `mdx: { optimize: false }` forced; the rendered HTML is structurally equivalent for element names, attributes, and non-whitespace text. Render parity is semantic and structural rather than byte-identical: raw bytes differ due to serializer escaping and inter-block whitespace, but the rendered document is lossless.

  Spot-checked the starter `components` page, which includes JSX tags in prose, inline code with `<...>`, quoted code, and package names. The optimized and opt-out renders preserve those special-character text probes and match structurally.

  Constrain the supported Astro peer range to `>=7.0.0 <7.1.0 || >=7.2.0 <8.0.0`: the 7.1.x line is excluded while its static-build regression is open upstream, but 7.2.x is admitted (verified against a sub-path build). Generated templates and the dev pin stay on the verified 7.0.x line.

- [#76](https://github.com/cloudflare/nimbus/pull/76) [`acfac20`](https://github.com/cloudflare/nimbus/commit/acfac2047b79711b99c586485814dd18abb3c4f9) Thanks [@mvvmm](https://github.com/mvvmm)! - Replace `astro-icon` with a built-in icon system. This is a breaking change for any project using `astro-icon` directly.

  **Why:** `astro-icon` stamped a generated `lastModified` timestamp into its virtual module on every build, invalidating thousands of cached pages in Astro's incremental build cache. The package is unmaintained so an upstream fix isn't coming.

  **What's new:** Nimbus now provides `virtual:nimbus/icons` (a Vite plugin) and `@cloudflare/nimbus-docs/components/Icon.astro`. The plugin auto-detects installed `@iconify-json/*` packages and loads local SVGs from `src/icons/`. The component API is compatible with `astro-icon` (`name`, `size`, `width`, `height`, `is:inline`, `title`, `desc`, and all `<svg>` attributes). SVG bodies are passed through `replaceIDs` so internal IDs (clipPath, mask, gradient defs) are unique per render — preventing collisions when the same icon appears more than once on a page.

  **Breaking changes:**

  - Remove `astro-icon` from your `package.json` and `astro.config.ts`
  - Replace `import { Icon } from "astro-icon/components"` with `import Icon from "@cloudflare/nimbus-docs/components/Icon.astro"`
  - SVG output structure changed: SVGs are always inlined; the previous `<symbol>`/`<use>` pattern produced duplicate DOM IDs when the same icon was used more than once on a page, so it has been removed. Any CSS or JS targeting `symbol` or `use` elements will need updating.

  **Migration:**

  ```diff
  - import { Icon } from "astro-icon/components";
  + import Icon from "@cloudflare/nimbus-docs/components/Icon.astro";
  ```

  Starter templates updated: removed `astro-icon` dependency and `icon()` integration from `astro.config.ts`; all component imports updated to the new path.

### Patch Changes

- [#77](https://github.com/cloudflare/nimbus/pull/77) [`1c49268`](https://github.com/cloudflare/nimbus/commit/1c49268f0a0a5cb3bf1c2473dddfa43dd7837014) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix `NimbusHead` emitting base-less SEO URLs on sub-path deployments (e.g. `base: '/docs'`).

  `new URL(path, Astro.site)` resolves against the origin only and drops the configured `base`, so the `rel=sitemap` link, the LLM-index `rel=alternate`, `og:image`/`twitter:image`, the JSON-LD `isPartOf.url`, the versioned `canonical`, and the cross-version `rel=alternate` all pointed at the origin root and 404'd under a sub-path. Every internal path handed to `new URL(..., Astro.site)` is now `base`-prefixed via a `withBase` helper, matching the existing `BASE_URL` handling for the favicon and Shiki stylesheet.

  Root deployments (`base: '/'`) are unaffected: the helper is a no-op when no base is configured, and already-based paths pass through unchanged (idempotent).

- [#80](https://github.com/cloudflare/nimbus/pull/80) [`ec71a7b`](https://github.com/cloudflare/nimbus/commit/ec71a7b9d4cc3061d4d5d70478ba4b8e002aab6d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix syntax-highlighted code rendering uncoloured in dev on sites with a non-root `base` (e.g. `base: "/docs"`). The dev middleware that serves `_nimbus/shiki.css` compared the request path exactly against the based asset path, but Vite strips `base` from `req.url` at a non-root base, so the request 404'd and tokens fell back to their inherited colour. It now matches by suffix, serving the stylesheet regardless of how Vite presents `base`. Production was unaffected — the stylesheet is written statically at build time.

## 0.9.0

### Minor Changes

- [#64](https://github.com/cloudflare/nimbus/pull/64) [`e1e4e8d`](https://github.com/cloudflare/nimbus/commit/e1e4e8d313952ffb197eb31f0a63983e93d20adc) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add `nimbus-docs check` — a build-free preflight that reports readiness honestly

  One command a human, CI, or agent runs to catch setup, structural, authoring, and type problems before a build. It runs four categories — environment (Node floor, config locatable, `site` not a placeholder, pagefind, wrangler), structure (config Zod, duplicate routes, MDX component resolution — the same validators the build gates on), authoring (the shipped lint rules), and types (a build-free type-check) — and normalizes every result into one envelope.

  The types category type-checks your TypeScript with your project's own `tsc`, build-free — no `astro build`, no `astro sync`, nothing spawned (your TypeScript is resolved from your project, never bundled into the CLI). Astro transpiles rather than type-checks, so a type error never fails the build on its own; catching it in the preflight is the point. Because `tsc` can't parse `.astro` SFCs, their internals and prop types are out of scope (that needs `astro check`); an injected ambient `declare module "*.astro"` keeps `.ts` files that import `.astro` components from being false-flagged.

  **The report separates two axes that a naive error count fuses: buildability vs. correctness, and evaluated vs. not-evaluated.** `--json` carries three top-level signals:

  - **`status`** (`passed` | `failed` | `partial`) — the whole-run verdict across every scope that ran.
  - **`readiness`** (`buildable` | `blocked` | `unknown`) — derived from env + structure only: does the project clear Nimbus' buildability checks? A type error is `status: failed` but `readiness: buildable` (the site still builds — Astro strips types); a placeholder `site` is `blocked`.
  - **`ok`** — kept for back-compat, still exactly `errors === 0`.

  Exit is `1` only when `status === "failed"` (`ok === false`); `partial` and `readiness` never move it. Usage errors are `2`.

  Coverage is a first-class channel, not a fake warning. A sub-check that can't run yet — opt-in authoring rules or link-checking before `astro build` materializes `.nimbus/lint.json` / `.nimbus/routes.json`, or the type-check before `.astro/types.d.ts` exists — is reported as a **note** under `scopes[].notes[{ code, reason, requiresBuild?, requiresInput? }]`, counted in `summary.notes`. A note is never a `finding`, never carries a `fix`, and never affects the exit code; it resolves by making the missing thing exist (a build), not by `--fix`. A run that skipped types or authoring rules therefore never declares itself build-ready on an unverified scope. The headline is earned: _"Buildable"_ on a scaffold whose correctness scopes are still notes, _"Ready"_ only when every scope that ran evaluated clean with zero notes.

  - `--json` emits `{ ok, status, readiness, summary{errors,warnings,notes,fixable,durationMs}, scopes[{scope,status,reason?,notes[]}], findings[{scope,code,severity,file,line,message,fixable,fix}] }`. An agent's fix loop terminates on `status !== "failed" && summary.fixable === 0` — a `partial` run with nothing left to fix is a stop (optionally build, then re-check), not a `--fix` retry.
  - `--fix` applies safe fixes (installs, config rewrites via a static parse of `astro.config.ts`), prompting on a TTY for values it can't invent (e.g. the production `site` URL) and skipping them headless.
  - `--env` / `--structure` / `--lint` / `--types` run a single category.
  - `init` now ends with the env readiness pass — using the same scope-status vocabulary — so a fresh scaffold hears about a placeholder `site` at setup time.

  `lint` is preserved as a first-class command with its own "zero `.mdx` → exit 1" guard; `check --lint` runs the same rules inside the preflight envelope. (Unlike `lint`, a config-only project with no `.mdx` is not an error for `check`.)

  Config validation for `site` is now stricter: it must be an absolute `http(s)://` URL with a host. Previously a value missing the `//` (e.g. `https:example.com`) slipped through `new URL()` and shipped a broken canonical origin; it is now rejected both build-free by `check` and at build time by the config gate.

## 0.8.2

### Patch Changes

- [#59](https://github.com/cloudflare/nimbus/pull/59) [`01a5d23`](https://github.com/cloudflare/nimbus/commit/01a5d23c1e18340fc5a05ee2b0848c81d3eea9fd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix overview-leaf reordering a flat top-level sidebar per page

  In `indexDisplay: "overview-leaf"` mode, the section-root pin relabelled and moved any top-level link whose slug matched the current section — including standalone top-level pages with no content beneath them. On a flat top-level of single pages, that pulled the current page to the front and renamed it "Overview" on every page. Pinning now requires the section to actually have content under it, so standalone pages stay put and keep their label.

## 0.8.1

### Patch Changes

- [#55](https://github.com/cloudflare/nimbus/pull/55) [`a590ebd`](https://github.com/cloudflare/nimbus/commit/a590ebd85e67b52a8e4b337c5d89801c352584ab) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - CLI hints now print a runnable, scoped invocation instead of the bare `nimbus-docs` binary. Error messages, install hints, and `--help` reference `pnpm dlx @cloudflare/nimbus-docs …` (matched to your package manager — `npx` / `yarn dlx` / `bunx`), so a first-run `dlx`/`npx` user can copy-paste them, and they never resolve the unrelated legacy _unscoped_ `nimbus-docs` package on npm. For example, an unknown slug now suggests `pnpm dlx @cloudflare/nimbus-docs list` rather than `nimbus-docs list`. Once `@cloudflare/nimbus-docs` is a project dependency you can still call the `nimbus-docs` bin directly (via `pnpm exec` or an npm script) — `--help` documents both. The "framework is behind" nudge from `outdated` now suggests your package manager's update command instead of a hardcoded `npm update`.

## 0.8.0

### Minor Changes

- [#42](https://github.com/cloudflare/nimbus/pull/42) [`8e4e210`](https://github.com/cloudflare/nimbus/commit/8e4e21081a77fff3779fad559b9e82149fa97a66) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add the ownership + upgrade loop to the `nimbus-docs` CLI:

  - **`nimbus-docs init`** — reconstruct a `nimbus.json` for a project that lacks one (scaffolded before this record existed, an existing Astro site adopting Nimbus, or a deleted record), matching installed components against the registry and marking what it can't recover.
  - **`nimbus-docs outdated`** — a read-only check across both tiers: starter files behind their `templates-v*` tag (which `git diff` can't show) and registry components whose recorded bytes differ from the registry.
  - **`nimbus-docs diff [file]`** / **`diff --apply <file>`** — review upstream/your changes to starter files, and pull a clean upstream change per file (never a merge).
  - **`nimbus-docs add <slug> --overwrite`** — re-install a component over your copy (review with `git diff`). `add` also records each install in `nimbus.json`.

  Also adds a `getRouteFlags` layout-flag helper and a CI guard for the registry tier invariants.

  **Migration — `add --yes` no longer overwrites files you own.** It now assents to prompts (dependency installs, etc.) but keeps existing files on conflict, so a bare `-y` in CI never clobbers your code. Use `--overwrite` to replace files.

  ```bash
  # before — --yes overwrote conflicting files
  nimbus-docs add card --yes

  # after — replace files explicitly
  nimbus-docs add card --overwrite
  ```

- [#34](https://github.com/cloudflare/nimbus/pull/34) [`73bbecf`](https://github.com/cloudflare/nimbus/commit/73bbecfddcd788a0eaecb3d0eb9c404b4b4a1882) Thanks [@mvvmm](https://github.com/mvvmm)! - `nimbus/internal-link` and `nimbus/image-ref` now match their `ignore: string[]` option against full glob syntax (`**`, `*`, `{a,b}`, extglobs, …) via `picomatch`, not just an exact match or a `prefix` immediately followed by `/**`. In particular, a leading any-depth wildcard like `**/llms.txt` is now supported — the previous hand-rolled matcher had no way to express that.

  Existing `ignore` lists using only exact paths or `prefix/**` patterns keep working unchanged.

## 0.7.1

### Patch Changes

- [#36](https://github.com/cloudflare/nimbus/pull/36) [`738c8a0`](https://github.com/cloudflare/nimbus/commit/738c8a090de1bd30899849c91ec07eb5a30e0645) Thanks [@mvvmm](https://github.com/mvvmm)! - Merge partial headings into the parent page's TOC. `<Render file="..." />`
  partials that contain literal markdown headings (`## Foo`) now contribute
  those headings to the parent page's "On this page" table of contents, in
  document order, recursively. Pass `partialHeadings: { resolvePartialId }`
  to `getDocsPageProps()` / `getCollectionPageProps()` to customise how
  `<Render>` attributes map to a partial collection id.

## 0.7.0

### Minor Changes

- [#27](https://github.com/cloudflare/nimbus/pull/27) [`1ebfb6c`](https://github.com/cloudflare/nimbus/commit/1ebfb6ccb275aee75d2c39b55407dcf731e4e142) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add `icon` to sidebar groups — an optional leading icon (astro-icon name) before the group label. Set it two ways: on a directory's `index` frontmatter (`sidebar: { group: { icon: "ph:…" } }`) or on a config `sidebar.items` group entry (`{ label, icon: "ph:…", autogenerate: … }`). Threaded through the group schema, `SidebarGroupItem` / `SidebarConfigItem` types, and the sidebar tree builder (both the content-derived and config-defined paths).

## 0.6.1

### Patch Changes

- [#22](https://github.com/cloudflare/nimbus/pull/22) [`7ec9715`](https://github.com/cloudflare/nimbus/commit/7ec9715802bda52f235f6c78ce06383a6ede365a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Republish with npm provenance attestations. Supersedes 0.6.0 / 0.5.0, which published without provenance and before the repo was public.

## 0.6.0

### Minor Changes

- [#20](https://github.com/cloudflare/nimbus/pull/20) [`fde68eb`](https://github.com/cloudflare/nimbus/commit/fde68eb638a113495253b875dd57f0cf4a400be9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Rename to the `@cloudflare` npm scope

  `nimbus-docs` → `@cloudflare/nimbus-docs` and `create-nimbus-docs` →
  `@cloudflare/create-nimbus-docs`. The unscoped packages are deprecated and
  receive no further releases.

  **Migration:**

  - Framework: `pnpm remove nimbus-docs && pnpm add @cloudflare/nimbus-docs`, then
    update imports — `from "nimbus-docs"` → `from "@cloudflare/nimbus-docs"`
    (every subpath follows: `/content`, `/schemas`, `/types`, `/client`,
    `/markdown`, `/react`, `/lib/pkgm`, `/components/NimbusHead.astro`). The
    `nimbus-docs` CLI bin name is unchanged.
  - Scaffolder: `pnpm create nimbus-docs` → `pnpm create @cloudflare/nimbus-docs`.

  No API, config, schema, or runtime behavior change — only the package names and
  import paths.

### Patch Changes

- [#18](https://github.com/cloudflare/nimbus/pull/18) [`24fd3b0`](https://github.com/cloudflare/nimbus/commit/24fd3b04ec184a67d4e0ee880ddab42c17ba699c) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix `@shikijs/types` dedup so `Code.astro` typechecks in consuming sites

  The published `dist` inlined a local copy of `@shikijs/types`'s
  `ShikiTransformer` surface instead of importing it, so `defaultCodeTransformers`
  never deduped against the `@shikijs/types` that Astro's `<Code>` uses — breaking
  `astro check` in scaffolded sites. The build now keeps `@shikijs/types` and
  `@shikijs/transformers` as external type imports in the emitted `.d.ts`, and
  `@shikijs/types` is a runtime dependency (`^4.2.0`) so the import resolves for
  consumers. No API or runtime behavior change.

## 0.5.0

### Minor Changes

- [#16](https://github.com/cloudflare/nimbus/pull/16) [`4abd409`](https://github.com/cloudflare/nimbus/commit/4abd4096a4437b9d7b0428d4aeec254d4e50d708) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Remove the built-in incremental-build cache

  The `incrementalBuilds` option, the `partialResolver` hook, and the
  `nimbus-docs clean` command are gone, along with the internal cache module
  that backed them. Astro 7 owns incremental building now, and running a second
  cache on top of it under `node_modules/.astro` was redundant and a
  stale-serve risk.

  **Breaking:** if you passed `incrementalBuilds` or `partialResolver` to
  `nimbus()`, remove them — they no longer exist on `NimbusIntegrationOptions`.
  No replacement is needed; a plain `astro build` is the supported path, and
  Astro 7's native incremental building applies without any Nimbus opt-in.

## 0.4.0

### Minor Changes

- [#13](https://github.com/cloudflare/nimbus/pull/13) [`456ca74`](https://github.com/cloudflare/nimbus/commit/456ca74bd6442b94d272d2e114a8be81211a73cd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Move to Astro 7

  `nimbus-docs` now peers on `astro ^7.0.0` (was `>=6.4.0 <7.0.0`) and builds
  against the Astro 7 ecosystem: `@astrojs/mdx ^7`, `@astrojs/markdown-satteri
^0.3.4` (Sätteri `^0.9`), Vite 8. The markdown pipeline — Sätteri plus the
  `hastPlugins`/`mdastPlugins` seam and Shiki dual-theme output — is unchanged;
  the Sätteri `0.6→0.9` jump left the plugin-definition types intact, so no
  seam code moved.

  Astro 7 makes Sätteri the default processor, which unblocks opt-in server
  output alongside it (the gate for hosted MCP, Ask AI, and content
  negotiation).

  **Starter templates**: Tailwind v4 now wires through `@tailwindcss/vite`
  instead of the PostCSS plugin, which does not build under Astro 7's Vite 8
  bundler. Scaffolded projects gain `@tailwindcss/vite` and drop
  `@tailwindcss/postcss` + `postcss.config.mjs`.

  **Breaking (peer)**: sites must be on Astro 7. The `unified()` escape hatch
  for remark/rehype plugins still works, but `@astrojs/markdown-remark` must
  now be installed explicitly (`pnpm add @astrojs/markdown-remark`) — pnpm does
  not expose it for import even though `@astrojs/mdx` pulls it transitively.

## 0.3.0

### Minor Changes

- [#9](https://github.com/cloudflare/nimbus/pull/9) [`d83ef06`](https://github.com/cloudflare/nimbus/commit/d83ef0620863f976510d299f58658151f9378a36) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Ship the static agent-surface layer: full corpus, raw-source twins, version labels

  - **`/llms-full.txt`** — the whole published site as one deterministic
    markdown document, via the new `renderCorpusMarkdown()` helper behind a
    ten-line starter route. Scope matches the root `llms.txt` (primary +
    secondary collections, non-current doc versions excluded); collation is
    sorted and timestamp-free, so output is byte-identical across rebuilds.
    `/llms.txt` links to it.
  - **Raw-source twin at `<page>/index.mdx`** — the authored MDX body served
    verbatim with the same canonical frontmatter block as the `.md` twin.
    Twin grammar: `index.md` is the downleveled render for reading,
    `index.mdx` is the source. The `.md` twin's `Source:` line now points at
    the `.mdx` twin instead of itself.
  - **`IndexedEntry` gains `sourceUrl`** (site-relative URL of the raw-source
    twin; `undefined` for entries without a string body) **and `version`**
    (the entry's version label resolved from the `versions` manifest;
    `undefined` on unversioned sites and non-docs collections). On versioned
    sites every twin's frontmatter carries a `version:` label so agents can
    pin a version; unversioned sites are byte-for-byte unchanged.
  - **`astro` peer range is now `>=6.4.0 <7.0.0`**, declaring the Astro 6
    requirement that `@astrojs/mdx@6` always implied. Astro 7 support lands
    as its own release.

## 0.2.2

### Patch Changes

- [#7](https://github.com/cloudflare/nimbus/pull/7) [`692bd5e`](https://github.com/cloudflare/nimbus/commit/692bd5e042e321349664592673a82feb15df96ae) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix `sidebar.isolate` collapsing the rail when a page links out of the boundary

  When `sidebar.isolate.boundaries` was configured (e.g. `["learning-paths/*"]`),
  a single page inside the boundary group that linked **out** of the boundary's
  URL subtree — a relative cross-section `external_link` — made `isolateToBoundary`
  discard the module containing it (and its parent boundary group) and fall through
  to the first fully-in-prefix group in DFS order. Every page under that learning
  path then rendered the wrong rail: a sibling module (or a clean nested subfolder)
  flattened, or — under a multi-segment glob — the rail silently left unisolated.

  The boundary group is now identified positively instead of by "all descendants
  under the prefix." Groups are stamped at build time with the URL subtree they
  own (`_routeKey`): an autogenerate group's directory path, a non-primary
  collection mount, or a manual group's `segment`. `isolateToBoundary` selects
  the stamped group whose key equals the glob-implied prefix **and** which
  contains the current page (via the existing `containsRouteKey`, already robust
  to `_neverActive` links and `_indexNeverActive`/external landings).
  `flattenSidebar` is unchanged, so `getPrevNext` pagination is unaffected.

  Behavior notes:

  - Selection now pins to the glob-implied depth. On the rare nested-wrapper
    single-path tree — where the previous code isolated at whatever wrapper
    happened to be fully in-prefix — the isolated rail now sits at the glob depth
    instead. This aligns single- and multi-path trees, which previously diverged.
  - A group must declare the URL subtree it owns to be an isolate boundary
    (autogenerate `directory`, collection mount, or manual `segment`). A plain
    manual `{ items }` group with no `segment` is treated as a visual grouping
    rather than a URL boundary; if such a group previously isolated via the old
    descendant scan, add a `segment` to keep it selectable.

## 0.2.1

### Patch Changes

- [#4](https://github.com/cloudflare/nimbus/pull/4) [`1ae3a78`](https://github.com/cloudflare/nimbus/commit/1ae3a78e98e4458f8ea7158627e6dd16c918bce5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix three defects found by post-0.2.0

  - **Wide tables no longer overflow the page.** A table with more columns than
    the content column could fit slid under the TOC rail and forced page-level
    horizontal scroll on desktop (the old scroll fallback only applied under
    640px). A `<table>` can't both fill its column and scroll — `overflow` is
    ignored on `display: table` — so scroll now lives on a wrapper:
    `nimbus-docs/markdown` exports a `tableScroll()` hast plugin that wraps
    class-less tables in a `.nb-table-scroll` container, and the starter wires it
    up with matching styles. Short tables still fill the column with no dead
    space.
  - **`<Badge>label</Badge>` renders its children.** The `text` prop is now
    optional and falls back to `<slot />`; previously a slotted label was
    silently dropped and the badge rendered empty.
  - **`nimbus-docs add` no longer crashes in non-TTY environments.** A file
    conflict without `--yes` in CI, a pipe, or an agent crashed with a raw
    `uv_tty_init returned EINVAL` trace when the overwrite prompt tried to open a
    TTY that wasn't there. It now detects non-interactive stdin and exits with an
    actionable message pointing at `--yes`.

## 0.2.0

### Minor Changes

- [`24113e0`](https://github.com/cloudflare/nimbus/commit/24113e0aa7b999618fb7d1503ca17ba3e0cdc86b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Clear the Node and pnpm version gates that broke a fresh scaffold

  - **Node floor raised to `>=22.12.0`.** Astro requires Node ≥ 22.12; the old
    `>=20.0.0` promise was a floor a scaffolded site could not actually build on
    (Node 20 is EOL and fails `astro build` with `Node.js v20.x is not supported
by Astro!`). CI now runs Node 24 everywhere.
  - **`pnpm install` no longer hard-fails under modern pnpm.** pnpm ≥ 10 gates
    dependency install scripts and pnpm ≥ 11 turns an ignored build into a hard
    error (`ERR_PNPM_IGNORED_BUILDS`, exit 1). Scaffolded projects now ship a
    `pnpm-workspace.yaml` that declines exactly the packages with install scripts
    — `esbuild` and `sharp` (plus `workerd` on the Cloudflare target, which pulls
    `wrangler`) — never a blanket approval. All three ship working prebuilds, so
    the site still builds while the supply-chain surface stays minimal. Verified
    green on pnpm 9, 10, 11, and npm.
