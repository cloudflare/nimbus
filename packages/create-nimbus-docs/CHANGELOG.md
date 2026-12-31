# @cloudflare/create-nimbus-docs

## 0.10.1

### Patch Changes

- [#481](https://github.com/cloudflare/nimbus/pull/481) [`dc82bc3`](https://github.com/cloudflare/nimbus/commit/dc82bc39948a95489373b101aef2a497e0c2cca2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Docs pages and API pages with a table of contents no longer jump sideways while they load on wide screens.

## 0.10.0

### Minor Changes

- [#463](https://github.com/cloudflare/nimbus/pull/463) [`516fe1a`](https://github.com/cloudflare/nimbus/commit/516fe1aeabac917c04edd9230d2d95839db58268) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New `api-example`, `api-fields` and `api-operations` components show an operation's request and response, its fields, or a list of operations in a guide, by coordinate. Install them with `nimbus-docs add`.
  - A page's Markdown renders them as code blocks, tables and links.
  - An unknown coordinate, field or sample name fails the build.

- [#464](https://github.com/cloudflare/nimbus/pull/464) [`761f492`](https://github.com/cloudflare/nimbus/commit/761f49277d0c8e6343d338594d11e234a63ed015) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New Cloudflare sites build and deploy with the local Cloudflare CLI (`cf`). Use Node 24.22.0 or a newer 24.x patch. Existing Wrangler sites can keep their setup or follow the [migration guide](https://nimbus-docs.com/deploy/cloudflare/#move-from-wrangler-to-cf) when ready.

### Patch Changes

- [#455](https://github.com/cloudflare/nimbus/pull/455) [`967cffe`](https://github.com/cloudflare/nimbus/commit/967cffe5829a47803694cdc9d1867ee5d3b46fd2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro check` runs again on new sites installed with npm or bun, instead of failing with `convertToTsx is not a function`. If an existing npm or bun site fails this way, remove the starter's `"@emnapi/runtime": "1.11.3"` from its `devDependencies`, delete `node_modules` and the lockfile, and reinstall.

- [#441](https://github.com/cloudflare/nimbus/pull/441) [`e641ab1`](https://github.com/cloudflare/nimbus/commit/e641ab132c7d8ceb6d40b3cb60e80b85cdd177c6) Thanks [@ematipico](https://github.com/ematipico)! - - An API field list's `{ 3 properties }` toggles open and close as soon as the page shows, before its JavaScript loads, and without it.
  - Screen readers name each toggle after its field or union option, as in "settings, 3 properties", rather than "3 properties" alone. They reach it after the field's description, and so does Tab.
  - Safari's Tab key reaches the toggles.
  - In browsers without CSS `anchor-scope` (Chrome before 131, Firefox before 147, Safari before 26), a toggle sits under its field's description instead of at the end of the signature line.

- [#329](https://github.com/cloudflare/nimbus/pull/329) [`8bf3b4d`](https://github.com/cloudflare/nimbus/commit/8bf3b4db9dc8ee3a78dab3258a04e510d9b5e366) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Nimbus serves `/nimbus-api/coordinates.json` itself, so new sites have no `src/pages/nimbus-api/coordinates.json.ts`. An existing site's file keeps serving the path and wins; `nimbus-docs check` says when it's the starter's unchanged copy, which can be deleted.

- [#467](https://github.com/cloudflare/nimbus/pull/467) [`319ff60`](https://github.com/cloudflare/nimbus/commit/319ff60d526dd4a89f0df9fe76530993198c6720) Thanks [@benbalter](https://github.com/benbalter)! - - The API home search shows each result's sidebar section above its title, so pages that share a title read differently. `NavListRow` gains `ancestors`, the labels of the row's sidebar ancestors.

- [#447](https://github.com/cloudflare/nimbus/pull/447) [`bb1c445`](https://github.com/cloudflare/nimbus/commit/bb1c445cab2d7d443f0a9025ccb69c1a06fb427d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Review mode: in `astro dev`, press ⇧⌘E (Ctrl+Shift+E on Windows and Linux) to edit a docs page where it renders, and Nimbus writes the change into its `.md` or `.mdx` source.
  - `review.shortcut` changes the keys, and `review: { enabled: false }` removes review mode.
  - Components on a page that client-side navigation or a re-render removes are released.
  - The tabs underline follows its label when the label changes size.

- [#438](https://github.com/cloudflare/nimbus/pull/438) [`15bbbb3`](https://github.com/cloudflare/nimbus/commit/15bbbb3c56c488f2e3e4c477e1cc09158d91b1f4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The Authorization section names a security scheme by its display name when the spec gives one, and shows its description.

- [#440](https://github.com/cloudflare/nimbus/pull/440) [`5939ce4`](https://github.com/cloudflare/nimbus/commit/5939ce4157356907aac5708b0b05abf28212028f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An inline scalar union option's description renders as Markdown, like a field's, instead of showing its backticks and links as text.

## 0.9.1

### Patch Changes

- [#406](https://github.com/cloudflare/nimbus/pull/406) [`3c26de5`](https://github.com/cloudflare/nimbus/commit/3c26de5c6011946ffd1dd6fe52dbbc92eb0d3d22) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Markdown renders through Sätteri 0.11; pages are unchanged.
  - New sites start on Astro 7.4.8 and Pagefind 1.6.

- [#405](https://github.com/cloudflare/nimbus/pull/405) [`285b678`](https://github.com/cloudflare/nimbus/commit/285b678ba0afa736503c9f9daa3876ea189fce0f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Search from a deprecated version's page that the build didn't index, such as an older version of an API that puts its version in the query, finds the current pages instead of nothing.

- [#415](https://github.com/cloudflare/nimbus/pull/415) [`60ed8fa`](https://github.com/cloudflare/nimbus/commit/60ed8fa658fd2fff5091c5ff14fad96768790de9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An `Icon` without a `title`, `aria-label` or `aria-labelledby` is hidden from screen readers.
  - A Markdown table's scroll box is a region named by its caption or its column headings.
  - The sidebar and table-of-contents rails follow `--nb-header-height`, and the sidebar's bottom fade shows.
  - The header's section tabs no longer scroll vertically.
  - Utilities on images inside `Frame` apply, so a `dark:hidden` / `hidden dark:block` pair shows one image per theme.
  - The sidebar nav is named, an `Aside` with its own title is announced with its type, the mobile page menu's focus ring shows in forced colours, and prose spacing applies inside tabs.

- [#433](https://github.com/cloudflare/nimbus/pull/433) [`7662895`](https://github.com/cloudflare/nimbus/commit/766289522e02c9a1bb32e79e6336f9b12ee747fb) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Switching between light and dark no longer fades the search bar, the sidebar filter and the active header tab behind the page: transitions are off for the frame that applies the theme.

- [#417](https://github.com/cloudflare/nimbus/pull/417) [`df4709e`](https://github.com/cloudflare/nimbus/commit/df4709ea8e9f4901936c39f8d246126dc54237bd) Thanks [@Jungzl](https://github.com/Jungzl)! - Align sticky docs chrome with the header's full height, including its bottom border, so the TOC and sidebars no longer shift by a pixel when scrolling back to the top.

## 0.9.0

### Minor Changes

- [#310](https://github.com/cloudflare/nimbus/pull/310) [`d993e42`](https://github.com/cloudflare/nimbus/commit/d993e4288f26b3267447b822fb2304e92edf1962) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Update Astro, Markdown, API parsing, image processing, and starter dependencies. Support Satori 0.63 alongside 0.26, while retaining the declaration bundler that preserves API extension types.

  Node.js 22.23.4 or newer is now required by Nimbus and newly generated sites. Upgrade Node locally and in CI and hosting build environments before updating Nimbus. Sites using Astro below 7.2.10 must also update Astro; new starters use Astro 7.4.2.

  Keep deployment-root sitemap URLs aligned with Astro's canonical URL for static and request-rendered pages, including sites hosted under a base path.

### Patch Changes

- [#374](https://github.com/cloudflare/nimbus/pull/374) [`da9e84a`](https://github.com/cloudflare/nimbus/commit/da9e84a79ad5aab971cfec29bd90b8191e059819) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The starter's agent directive and base layout cope with a site that serves no `llms.txt`: the directive names only the page's Markdown, or renders nothing.

- [#342](https://github.com/cloudflare/nimbus/pull/342) [`eb60d78`](https://github.com/cloudflare/nimbus/commit/eb60d786ba8057a6123d6c53f4c4b145150a060f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An API page's Authorization section shows each scheme's header example and scopes again, and names HTTP Bearer and Basic schemes (`Authorization: Bearer <token>`); its Markdown names the scheme too.
  - `ApiAuthView` has an optional `httpScheme`, the HTTP scheme lowercased (`bearer`, `basic`).

- [#341](https://github.com/cloudflare/nimbus/pull/341) [`7f146e0`](https://github.com/cloudflare/nimbus/commit/7f146e08af38b207700e275a10ebc4a6b462b2f1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages and their Markdown show fields declared beside a union, such as a DNS record's `id`, `created_on` and `meta` beside its record types: the fields first, then the options that add to them.
  - Object and array-of-object parameters list their fields, as body fields do.
  - A request or response body that isn't an object shows its type, and its badge names its media type instead of "JSON".

- [#331](https://github.com/cloudflare/nimbus/pull/331) [`c3d3cc6`](https://github.com/cloudflare/nimbus/commit/c3d3cc6e10fbfdb26204dadb4691a46157fb2b55) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API parameter rows show their example.
  - On a split API home, a table of contents link to a later part works without script and loads in place with it.

- [#368](https://github.com/cloudflare/nimbus/pull/368) [`00e64f3`](https://github.com/cloudflare/nimbus/commit/00e64f3a0daef64a2dc0c85e5e82ddd3b44b222e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - An API response example is one Tab stop, not two.
  - Long field names and inline code in field descriptions wrap on narrow screens, so API pages no longer scroll sideways on a phone.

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

- [#362](https://github.com/cloudflare/nimbus/pull/362) [`1fb505f`](https://github.com/cloudflare/nimbus/commit/1fb505fc2b0870d5a55526bd476dcea61cadd53a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - API pages show "Copy MCP URL" in their page actions when the site serves an MCP server, as docs pages do.

- [#378](https://github.com/cloudflare/nimbus/pull/378) [`5bc942d`](https://github.com/cloudflare/nimbus/commit/5bc942d9ebf35d179f261f6ca659813e032dd92d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Add Try it to API pages: with `tryIt` on an API and the `api-try-it` component, readers send requests from the code rail, straight from the browser or through the site's proxy, and see the response.
  - `ApiLayout` and `ApiCodeRail` take the panel through a `try-it` slot.
  - A JSON body can be edited as JSON or as fields; switching keeps every change.

- [#356](https://github.com/cloudflare/nimbus/pull/356) [`0a83b03`](https://github.com/cloudflare/nimbus/commit/0a83b0361052bbf9df0ba7f11a67a54fb9486c6d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `astro check` runs again on new sites installed with pnpm, instead of saying `@astrojs/check` isn't installed.

- [#376](https://github.com/cloudflare/nimbus/pull/376) [`28a3df0`](https://github.com/cloudflare/nimbus/commit/28a3df0b44e2f2a2b446c954d8b0f7ea4a31443f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The API code rail shows the reader's saved or linked code sample from the first paint, so it no longer resizes just after the page loads.
  - `choiceStateScript` in `@cloudflare/nimbus-docs/runtime` shows a remembered choice among server-rendered panels before the page paints. Mark the group with `data-nb-choice` (its storage key) and optionally `data-nb-choice-param`, its panels with `data-nb-choice-panel` and optionally `data-nb-choice-kind`, and its `<select>` with `data-nb-choice-select`, then render the script right after the group.
  - If you take the `api-code-rail` update, rename its old attributes in your own CSS, scripts and tests too.

- [#327](https://github.com/cloudflare/nimbus/pull/327) [`03c1609`](https://github.com/cloudflare/nimbus/commit/03c1609ca32cf6e08dea4f781626e8c0935162ed) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - New sites' `DocsLayout` and `ApiLayout` put the page's content before the sidebar in the HTML, so agents and text readers reach it first; pages look the same. The page actions row is a `<nav aria-label="Page actions">`, and the API union explorer's "View X schema →" link, which repeats the branch name's link, is marked `data-markdown-ignore`. `nimbus-docs migrate` lists them for existing sites as optional.

- [#367](https://github.com/cloudflare/nimbus/pull/367) [`4c18262`](https://github.com/cloudflare/nimbus/commit/4c18262b1c8c08ca8d97f7b646f8c1c85c09a2a3) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Generated cURL, TypeScript and Python samples no longer need `@readme/httpsnippet`; only `openapi-sampler` is needed for generated samples, and you can uninstall `@readme/httpsnippet`.
  - A TypeScript sample's options object wraps when its line would pass 80 characters, as the other samples already do.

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

- [#396](https://github.com/cloudflare/nimbus/pull/396) [`41680b1`](https://github.com/cloudflare/nimbus/commit/41680b15a5e318df7c30f774734b02e83be6e989) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Try it's authorization failure note no longer loses the top edge of its outline.

- [#396](https://github.com/cloudflare/nimbus/pull/396) [`c3d1f0a`](https://github.com/cloudflare/nimbus/commit/c3d1f0aafba0d42f4c2726695e9caa50244bb886) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `tryIt.testKey` is a public test key that Try it's API key and bearer token fields start with, so a reader can send a request without entering anything.
  - Try it's proxy refuses a request that sets `X-Real-IP`, `True-Client-IP`, `Forwarded`, `X-Forwarded-*` or `CF-Connecting-IP`, so a caller can't pose as another address to the API.

## 0.8.3

### Patch Changes

- [#332](https://github.com/cloudflare/nimbus/pull/332) [`b80ac5b`](https://github.com/cloudflare/nimbus/commit/b80ac5ba304e2deb5d2b36801de18e4abcd87d62) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - `--template api` names the site after its spec: `title` and `description` come from the spec's `info`.

- [#330](https://github.com/cloudflare/nimbus/pull/330) [`549917d`](https://github.com/cloudflare/nimbus/commit/549917dbaeed638143365f2e6ffd564b089f3ccd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The API field explorer drops the `object or object` tooltip, lists every branch of a discriminator union, shows a scalar branch's literals, names a field's schema (a named array schema as `Name (array)`), and opens a union of unions to its first fields.

- [#325](https://github.com/cloudflare/nimbus/pull/325) [`35c2a86`](https://github.com/cloudflare/nimbus/commit/35c2a86ef6b85f24b943e59b62f755bb473ef8a1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Typing in or clearing the search box cancels a search still in flight, so its results never replace what you typed since.

## 0.8.2

### Patch Changes

- [#309](https://github.com/cloudflare/nimbus/pull/309) [`6c20aff`](https://github.com/cloudflare/nimbus/commit/6c20afff42806719bbf15e87471609ef23c5bd5b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The starter's union explorer opens nested unions, labels `anyOf` and `oneOf`, shows a branch's `title`, and anchors whatever the page data anchors. `ApiFieldRow` and `ApiUnionExplorer` no longer take an `anchored` prop.

## 0.8.1

### Patch Changes

- [#135](https://github.com/cloudflare/nimbus/pull/135) [`1ee21b9`](https://github.com/cloudflare/nimbus/commit/1ee21b92916d354b2deb5d1f074f0f8f4eefd1e4) Thanks [@dependabot](https://github.com/apps/dependabot)! - Update the interactive prompts to @clack/prompts 1.8.

- [#290](https://github.com/cloudflare/nimbus/pull/290) [`9ae48e4`](https://github.com/cloudflare/nimbus/commit/9ae48e4355145866788dad9aa5b340a077139560) Thanks [@dependabot](https://github.com/apps/dependabot)! - New projects start on Astro 7.3.3, which includes a security fix in its SVG optimizer.

## 0.8.0

### Minor Changes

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

- [#278](https://github.com/cloudflare/nimbus/pull/278) [`b6d4837`](https://github.com/cloudflare/nimbus/commit/b6d4837d55103351e0e1b1a22599c07e3e877bdc) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Route files say how they render. `nimbus-docs check` reports each route Nimbus manages whose file disagrees with `rendering`, and `check --fix` rewrites it: the `prerender` line, getStaticPaths on built routes only, and the collection name in a collection route's page helper. Without `rendering`, Nimbus builds every one of these routes ahead of time, a collection route such as `src/pages/sdk/[...slug].astro` included. `rendering` still wins at build, which now warns once and lists the files.
  - A built dynamic route with no getStaticPaths fails the build, naming the file; Astro can't build it.
  - The page helpers take the collection as a second argument, such as `getCollectionPage(Astro, "sdk")` or `getApiRoute(Astro, "api", { homeChunkSize })`, so a request-rendered route needs no getStaticPaths to say which collection it serves. A route whose getStaticPaths and helper name different collections fails with `nimbus/collection-route-mismatch`.
  - `add adapter-*` updates route files after setting `rendering`, and its recipes run `check --fix`.
  - `outdated` and `diff` compare starter route files in the site's own mode, so a route `check --fix` edited doesn't read as a local change.
  - The starter's Markdown, `llms.txt` and docs page routes drop `export const prerender = true`; the site's `output` and `rendering` decide how they render. A scaffold with a server adapter writes its route files in the mode its `rendering` gives them.

- [#284](https://github.com/cloudflare/nimbus/pull/284) [`f256109`](https://github.com/cloudflare/nimbus/commit/f256109df2365de6e371b045abd88320652f4924) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - A new site can include an API reference: `--api` adds one at `/api`, from your OpenAPI 3.x file (`--api ./openapi.yaml`) or a sample, and `--template api` makes it the whole site, at `/`. Without flags, the scaffolder asks what the site includes, and it refuses a spec that isn't OpenAPI 3.x before writing anything.
  - `AGENT.md` in a site with an API reference says where its spec and route are; a site that is only the reference has no docs-writing sections.
  - The starter's header shows Docs and API reference tabs when a site has an API reference beside its docs.

### Patch Changes

- [#282](https://github.com/cloudflare/nimbus/pull/282) [`e983040`](https://github.com/cloudflare/nimbus/commit/e9830401bc788f3cc5eccf1935cb82cb3bf78290) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - The package READMEs describe Nimbus as the authoring tool for docs, with the CLI by task and the scaffolder's options.

- [#244](https://github.com/cloudflare/nimbus/pull/244) [`17bf1ce`](https://github.com/cloudflare/nimbus/commit/17bf1ce27555cb1cfde41384de5cf3baa0ee956d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `NIMBUS_BUILD_ONLY=docs-es` builds one collection, or a comma-separated set, and leaves the others empty; `dev`, `sync` and `check` ignore it with one notice.
  - A slice without the `docs` collection writes its sitemap, search bundle, stylesheet, assets and `llms-full.txt` under its prefix, and drops the root files the root slice serves.
  - The root slice's `llms.txt` lists every collection's `llms.txt`, and search merges the other slices' indexes at runtime.
  - `nimbus-docs lint` checks links into other slices against the previous build's routes, as warnings.
  - A slice build fails on an unknown collection, and on docs version collections split across slices. Slices work under Astro's `base`: every URL a slice serves and advertises is under it.
  - The route list `nimbus-docs lint` checks against reads `_redirects` where the Cloudflare adapter moves it when the site has a `base`, so redirects stay known to link checking.
  - `searchIndex` in `virtual:nimbus/config` names the search bundles as served URLs, base included. The starter's search provider loads its slice's bundle and merges the others.
  - A guide, "Build one locale or one part", with the Worker and zone routes per slice and a workflow that builds the slice a pull request touched.

- [#285](https://github.com/cloudflare/nimbus/pull/285) [`d45764d`](https://github.com/cloudflare/nimbus/commit/d45764d1e415c7cf888938c93ac2e5feabfdbb22) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `migrate`'s redesigned-starter step lists `src/components/logo.ts`, which the new `Logo.astro` imports.
  - Search results for API pages keep an operation's name, method and path apart, and no longer index the API home filter's Retry button.

- [#287](https://github.com/cloudflare/nimbus/pull/287) [`8758eeb`](https://github.com/cloudflare/nimbus/commit/8758eebf6ede1ddd9b65935a874711ceb9dc9abd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `lint` and `check` accept relative links between a content source's pages, which the build turns into page URLs.
  - Search in a slice of several collections skips the other collections' bundles instead of failing. `@cloudflare/nimbus-docs/client` exports `mergeSearchIndexes`, which the starter's search provider uses.
  - API operation pages keep field names, types and labels apart in search, and leave the expand controls out.
  - The search button's accessible name starts with its visible label, and API pages name their sidebars.

- [#243](https://github.com/cloudflare/nimbus/pull/243) [`5604125`](https://github.com/cloudflare/nimbus/commit/5604125caf0c1be174a63c5c25da79a6b1f52599) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `agents: { mcp: true }` serves a remote MCP server at `/mcp` with `list_pages` and `get_page` over the published Markdown, plus a Server Card at `/mcp/server-card`, a line in `llms.txt` and an entry in the AI catalog. It needs a server adapter and `@modelcontextprotocol/server`; `nimbus-docs check` reports a missing SDK.
  - Docs pages in the starter show a "Copy MCP URL" page action that copies the server URL when the server is on. On an existing site, run `nimbus-docs diff src/components/ConnectMcp.astro --apply` and `nimbus-docs diff src/components/connect-mcp.client.ts --apply`, then pass `{capabilities.mcpUrl && <ConnectMcp />}` to `<PageActions>` in `src/layouts/DocsLayout.astro`, as the Remote MCP server guide shows.

- [#287](https://github.com/cloudflare/nimbus/pull/287) [`8758eeb`](https://github.com/cloudflare/nimbus/commit/8758eebf6ede1ddd9b65935a874711ceb9dc9abd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add adapter-cloudflare` on a pnpm site declines workerd's build script first, so the install no longer fails.
  - A slice's Markdown images are published under its prefix, and Markdown images load in `astro dev`.
  - WebMCP search covers every slice, like the search dialog. On an existing site, pass `searchIndex` to it as the starter's `WebMCP.astro` does.
  - Search excerpts for request-rendered pages read as text, not Markdown syntax.
  - `add --overwrite` names the files that carry your edits.

- [#260](https://github.com/cloudflare/nimbus/pull/260) [`0c31e84`](https://github.com/cloudflare/nimbus/commit/0c31e846a224f92eb66552b7e58183ca2e4cccb9) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `add --overwrite` without a terminal keeps components you've edited and exits 1; `--overwrite --yes` replaces them and says how many carried edits.
  - `add a b` installs both; an unknown slug stops before anything is installed.
  - `check` says an optional upgrade stays listed until `migrate` records the version as reviewed.
  - New pnpm sites build pages with local images: `sharp` is a starter dependency.
  - `astro build --root <site>` from another folder finds the social-card font.

## 0.7.13

### Patch Changes

- [#225](https://github.com/cloudflare/nimbus/pull/225) [`6832653`](https://github.com/cloudflare/nimbus/commit/6832653822717d975079e8326269dbe1a1444a7d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Use the matching PR registry in on-demand preview scaffolds.

- [#257](https://github.com/cloudflare/nimbus/pull/257) [`e9a4360`](https://github.com/cloudflare/nimbus/commit/e9a4360ec80e3c7616a564dfaa5283b23013a87a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New Cloudflare projects, and `nimbus-docs add adapter-cloudflare` when `wrangler.jsonc` has no valid date, get a `compatibility_date` the installed Workers runtime supports instead of today's date, so local dev starts.

## 0.7.12

### Patch Changes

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

- [#214](https://github.com/cloudflare/nimbus/pull/214) [`825ffcf`](https://github.com/cloudflare/nimbus/commit/825ffcf7a4f6de2102e0af44f16bb788c5644ca4) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - API reference pages show the version picker for versioned APIs, in the sidebar and the mobile navigation.

- [#240](https://github.com/cloudflare/nimbus/pull/240) [`381b37a`](https://github.com/cloudflare/nimbus/commit/381b37aa9ba313e05103308172401f7af2c7f1b8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - `og:image:width` and `og:image:height` describe the image: generated cards stay 1200 × 630, a `socialImage` file in `public/` is measured at build time, and any other image gets no size tags. `NimbusHead` takes `socialImageSize` to set them for an image Nimbus can't measure.
  - The sitemap has `<lastmod>` on every documentation page, from frontmatter `lastUpdated` or the page's last commit, and `/sitemap.xml` is a copy of `sitemap-index.xml` unless the site serves its own.
  - The starter's `BaseLayout` passes `socialImageSize` through to `NimbusHead`, and the 404 page recipe writes the new title and `noindex`.
  - On a shallow clone, pages get no git dates instead of the wrong one, and the build says how to fetch the history.
  - The 404 page's title is `Page not found | <site>` and the page is `noindex`.

- [#233](https://github.com/cloudflare/nimbus/pull/233) [`1f2ce43`](https://github.com/cloudflare/nimbus/commit/1f2ce439031622f882ae39093a7bd0dc4c0621f6) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New sites open content images at full size on click. On an existing site, run `nimbus-docs add image-zoom` and render `<ImageZoom />` in `src/layouts/DocsLayout.astro`.

- [#224](https://github.com/cloudflare/nimbus/pull/224) [`79b05ef`](https://github.com/cloudflare/nimbus/commit/79b05efb52ef79876113bfeef67aaeae794193bd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - New `markdown.features` option turns on Sätteri syntax, such as `{ headingAttributes: true }` for `## Install {#install}` or `{ math: true }`. Pages, generated Markdown, reusable snippets and lint all follow it. New sites start with heading ids on.
  - Generated Markdown drops `{/* comments */}`.
  - Invalid MDX reports the file, line and fix instead of an internal error.

- [#236](https://github.com/cloudflare/nimbus/pull/236) [`fb759c5`](https://github.com/cloudflare/nimbus/commit/fb759c5f3ceae20612025473de1a86e617b5d41e) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - With the section route at `src/pages/[...section]/llms.txt.ts`, each sub-folder gets its own `llms.txt`, and its parent's index links to it under "Sections". New sites have this route; a `[section]` route keeps today's one index per top-level section.
  - An `llms-full.txt` over 25 MiB becomes an index of one `llms-full.txt` per section, split further where a section is still too big, so the site deploys to Cloudflare.
  - `LlmsEndpointReference` (from `@cloudflare/nimbus-docs/agent-endpoints`) adds `surface: "full"` on section references, for the per-section `llms-full.txt` files.

- [#216](https://github.com/cloudflare/nimbus/pull/216) [`647471a`](https://github.com/cloudflare/nimbus/commit/647471aecc1cc399ee0bb4b6568dc8e1bc93a806) Thanks [@sansynx](https://github.com/sansynx)! - Keep version-switcher entries exposed as navigation links, with the current page identified by `aria-current`, instead of listbox options

- [#230](https://github.com/cloudflare/nimbus/pull/230) [`25d21cf`](https://github.com/cloudflare/nimbus/commit/25d21cfa369f81bb6fe563f5f774dda1a6b41072) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Server scaffolds for Node, Vercel, and Netlify render docs pages on request, so Markdown negotiation works on them.
  - Scaffold into `.` or an empty folder, including a freshly cloned repository.
  - New repositories get a first commit; scaffolding inside an existing repository no longer creates a nested one.
  - `npm create` installs a handful of packages instead of the whole framework.
  - A missing package manager fails before anything is written, and a mistyped flag suggests the right one.
  - Yarn sites ignore `.yarn/` the way Yarn recommends, and pin Yarn inside a folder that pins another package manager.
  - The starter's `AGENT.md` explains sidebar groups, order, and links.
  - `nimbus-docs check` and `--help` show commands for your package manager.

- [#224](https://github.com/cloudflare/nimbus/pull/224) [`79b05ef`](https://github.com/cloudflare/nimbus/commit/79b05efb52ef79876113bfeef67aaeae794193bd) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Starter fixes:

  - The theme toggle no longer submits a surrounding form, reports its state to screen readers, and still switches when storage is blocked.
  - Closing a dialog no longer releases another overlay's scroll lock.
  - "Copy page" works in Safari, and a failed command copy shows it failed.
  - In search, Enter on the close button closes the dialog, and status messages are announced.
  - `<Render>` params can't replace registered components; small fixes to breadcrumbs and the mobile table of contents.
  - Banner content is rendered as written, like the rest of the site's content.

- [#223](https://github.com/cloudflare/nimbus/pull/223) [`c39fdfc`](https://github.com/cloudflare/nimbus/commit/c39fdfcb2c0a31c6cd34d10e5a83e1f563c697ce) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The docs version picker no longer appears on pages outside the docs versions, such as API reference and blog pages.

## 0.7.11

### Patch Changes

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
- Updated dependencies [[`a8e0d02`](https://github.com/cloudflare/nimbus/commit/a8e0d02232da3e0e9f6e1bb619651993403ca504), [`855091c`](https://github.com/cloudflare/nimbus/commit/855091cb8403c78f9c62b8278b62027262b4c237), [`d77ff08`](https://github.com/cloudflare/nimbus/commit/d77ff0888964d78e86f01cf6570c032836898d26), [`86b573a`](https://github.com/cloudflare/nimbus/commit/86b573a8e46ce83b8af879b3bfab8417bfc7d0e8), [`b8a8dbd`](https://github.com/cloudflare/nimbus/commit/b8a8dbd45eb69d980113ae982130aefba947fdc5), [`b685092`](https://github.com/cloudflare/nimbus/commit/b6850929ba3219614aeb5da1cee2cde2c5bfd190), [`7b8c3e8`](https://github.com/cloudflare/nimbus/commit/7b8c3e8575ef066548ea58b7a6fb0d136d11086b), [`7b76521`](https://github.com/cloudflare/nimbus/commit/7b765216aba248882e3d35c1226f9e63bb47e279), [`62d7956`](https://github.com/cloudflare/nimbus/commit/62d79561b3cdbe05342b9858c9eafd1da9e12d5a), [`2e200ce`](https://github.com/cloudflare/nimbus/commit/2e200ce500e487aad0e23a1c09a401d4f69f9db1), [`c17a945`](https://github.com/cloudflare/nimbus/commit/c17a945a811573731861e6cde132a56bddabecbc), [`bcc1b1e`](https://github.com/cloudflare/nimbus/commit/bcc1b1ed9972de34ff60fa260b77d0cf7990be29), [`bcfe446`](https://github.com/cloudflare/nimbus/commit/bcfe4466a972784c1eaa2d74d52af7c6f419cbc8)]:
  - @cloudflare/nimbus-docs@0.17.0

## 0.7.10

### Patch Changes

- [#191](https://github.com/cloudflare/nimbus/pull/191) [`11ebb39`](https://github.com/cloudflare/nimbus/commit/11ebb39c9ad606ce939e925021c0f59567ab677b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The `api-code-rail` component keys its sample picker by sample `id`, so several samples in one language each get their own option. It remembers the reader's language, not the exact sample: a saved language opens that language's first sample, and the choice syncs across open tabs. `?lang=` accepts a sample id or a language. With packages before 0.16.0, which give samples no `id`, the picker keys by language as before.

  `api-code-rail` is distributed through the registry, not the scaffolded template. Existing sites update it with `nimbus-docs add api-code-rail`, choosing Overwrite for `ApiCodeRail.astro` and `code-rail.client.ts`.

- [#189](https://github.com/cloudflare/nimbus/pull/189) [`5c96da8`](https://github.com/cloudflare/nimbus/commit/5c96da86ad9f5d5a1fdee4b83740d12e8c0b0400) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Refinements to the starter's API reference components:

  - Status and method colours are retuned. Method chips use a tint and a 25% line from the same palette (`--nb-m-*-tint`, `--nb-m-*-line`).
  - Field rows fold like code. A collapsed row ends in `{ 4 properties }`; an open row shows `{` on its signature and `}` under its children, centred on the guide line. "required" sits before the brace and never wraps away from it.
  - Union fields drop the variant list from their type text, since the list below names each variant. The full names show as a tooltip on the field name.
  - Constraints and default share one line. Field rows no longer show examples, because the code rail's request and response examples already include them. Long values wrap instead of widening the page.
  - The code rail's response toggle is a compact segmented control, and the header and response rows share 8px insets.
  - `LayerCard` takes `orientation="horizontal"`, which `ApiEndpointCard` uses. `Badge` gains an `outline` variant.
  - Medium weight replaces semibold, letter-spacing is removed, and hover states no longer animate colour.

- [#181](https://github.com/cloudflare/nimbus/pull/181) [`71ff242`](https://github.com/cloudflare/nimbus/commit/71ff2424f441c3d8fc57d09d69949365de81ed38) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add `sidebar` to `api` entries, so large API references stop putting the whole navigation tree in every page. `"full"` (the default) keeps today's behavior. `"on-demand"` includes top-level items plus the current page's branch. A collapsed group opens in place and loads its rows from its own page, where the sidebar lists them open; a group without a page, such as an `x-tagGroups` category, loads them from the API overview. Without JavaScript, a collapsed group's label still links to its page. The mode is read from the `api` entry in the Nimbus config, including for sites that pass their entry to `apiCollection({ … })`.

  ```ts
  api: [{ collection: "api", spec: "./src/api/openapi.yaml", sidebar: "on-demand" }],
  ```

  `ApiNavItem` gains optional `deferred` and `childrenHref` fields. `@cloudflare/nimbus-docs/client` adds `initNavSidebar()`, and `@cloudflare/nimbus-docs/runtime` adds `navStateScript`, an inline script, and `navBuildId`, which a sidebar renders as `data-nb-nav-build`. Together they keep a sidebar's open groups, loaded rows, and scroll position from page to page for the session, restored before the page paints and without replaying animations. Cached rows are tied to the build that rendered the page, so rows cached before a deployment are never shown after it, including on client-side navigation. `apiCollection({ … })` warns when it sets a `sidebar` the config doesn't match.

  A tag's `x-displayName` now sets its label in the sidebar, page title, and breadcrumbs, while its `name` still decides its coordinate and route. This lets a spec group hundreds of flat tags under readable parents.

  Group pages now list their subsections (`ApiSectionPage.sections`), in HTML and Markdown, so every page stays reachable without the sidebar. The API overview no longer links an `x-tagGroups` category to itself: it lists the category's member sections instead. Both changes apply in every sidebar mode.

  Starter components: `ApiSidebarItem` renders a deferred group as a closed group with an empty panel, and `ApiLayout` mounts `initNavSidebar` and the restore script for both the desktop rail and the mobile drawer. The API sidebar now keeps the groups a reader opened and its scroll position from page to page in every mode, and no longer fades or replays group animations during navigation. The mobile drawer moved ahead of the desktop rail in `ApiLayout`, so one inline script restores both before the page paints. `ApiBody` lists a group page's subsections.

  Existing sites keep working unchanged with the default `sidebar: "full"`. `"on-demand"` needs the new API components: with older ones, the build fails and names the outdated files. Update them with `nimbus-docs add api-layout`, choosing Overwrite for `api-layout` and `api-sidebar`. `nimbus-docs add` now warns when the registry serves components from a different release than the project's `@cloudflare/nimbus-docs`.

- [#182](https://github.com/cloudflare/nimbus/pull/182) [`9d2051c`](https://github.com/cloudflare/nimbus/commit/9d2051c4fb44eb9e5e4eb87db8cd081834fe7635) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Cloudflare server scaffolds depend on `@astrojs/cloudflare@~14.3.0`, matching `check`.

- Updated dependencies [[`11e6d85`](https://github.com/cloudflare/nimbus/commit/11e6d8588dc197f701799c1859e7d3dc86d91b54), [`18b0005`](https://github.com/cloudflare/nimbus/commit/18b0005b4f0069f434a0b7f282148d2454666f20), [`9f54406`](https://github.com/cloudflare/nimbus/commit/9f5440652bce7612aee42521a5ff7c4c544b8f1a), [`71ff242`](https://github.com/cloudflare/nimbus/commit/71ff2424f441c3d8fc57d09d69949365de81ed38), [`a14c58f`](https://github.com/cloudflare/nimbus/commit/a14c58f663475e003d7705fd096cc24defec4b2d), [`278a3ff`](https://github.com/cloudflare/nimbus/commit/278a3ffb96ced884c299fd02c92a605e136f4df5), [`e5fe9f3`](https://github.com/cloudflare/nimbus/commit/e5fe9f3e680cbf3128d2c9c2a1b38d4ced496dda), [`aff3e9f`](https://github.com/cloudflare/nimbus/commit/aff3e9f05f90de4b1ff0b0015f61754173aed405), [`9d2051c`](https://github.com/cloudflare/nimbus/commit/9d2051c4fb44eb9e5e4eb87db8cd081834fe7635)]:
  - @cloudflare/nimbus-docs@0.16.0

## 0.7.9

### Patch Changes

- [#179](https://github.com/cloudflare/nimbus/pull/179) [`8ded65b`](https://github.com/cloudflare/nimbus/commit/8ded65ba3eba209b2834ef008a5c855b4ca6f16c) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Yarn 2+ scaffolds install. A site scaffolded with `yarn dlx` or `yarn create` pins that Yarn in `package.json` `packageManager`, and the install runs without `yarn dlx`'s Plug'n'Play hooks. Before, corepack ran Yarn 1, the install failed with `Cannot find module 'pnpapi'`, and the suggested `yarn install` made a Yarn 1 project. `--package-manager yarn` pins Yarn too, when `yarn` in the new directory runs Yarn 2+.
  - A Yarn site created inside another Yarn project that doesn't list it as a workspace gets its own empty `yarn.lock` and installs, instead of failing with "doesn't seem to be part of the project". A workspace member still installs as a member.
  - When Yarn holds back a release published in the last day (`YN0016`, its `npmMinimalAgeGate` setting), the install failure says so.
  - Yarn sites ignore `.yarn/install-state.gz`.
  - Search works on sites whose Astro `base` has no trailing slash, such as `base: "/docs"`. Before, the dialog loaded `/pagefind/pagefind.js` instead of `/docs/pagefind/pagefind.js` and said "Search is available after a production build." Existing sites can take the fix with `npx @cloudflare/nimbus-docs diff src/components/ui/search/providers/pagefind.ts --apply`.
  - The empty starter's home page no longer adds a second H1 under its title.
  - The starter's `AGENT.md`:
    - Its upgrade steps now pull in starter fixes with `outdated` and `diff --apply`.
    - Feature recipes run with `add <feature-slug> --print`.
    - The Cloudflare audit is split into static and server output (server sites have no `assets.directory`).
    - It says a server site's `check` stays `partial` after a build, and what to do about an error with no fix.
  - The welcome page names `@cloudflare/nimbus-docs/content`.
- Updated dependencies [[`8ded65b`](https://github.com/cloudflare/nimbus/commit/8ded65ba3eba209b2834ef008a5c855b4ca6f16c)]:
  - @cloudflare/nimbus-docs@0.15.2

## 0.7.8

### Patch Changes

- [#176](https://github.com/cloudflare/nimbus/pull/176) [`3b3d33f`](https://github.com/cloudflare/nimbus/commit/3b3d33fd2c1bcc0c07e707af678c074e12132a25) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - New Cloudflare server sites install `@astrojs/cloudflare` 14.3, which fixes a crash on the first `astro dev` with a cold cache ("Dev server process exited before becoming ready").

- [#177](https://github.com/cloudflare/nimbus/pull/177) [`adb8efe`](https://github.com/cloudflare/nimbus/commit/adb8efe86094b0a8b7f00df1805edc3e2a8b04d5) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add the `copy-prompt` registry component. Run `nimbus-docs add copy-prompt` to install `CopyPrompt`, a one-line prompt with a **Copy prompt** button for readers to paste into an AI coding agent. New sites don't include it by default.

- [#173](https://github.com/cloudflare/nimbus/pull/173) [`60d0af3`](https://github.com/cloudflare/nimbus/commit/60d0af3e7b9e178549aea2314b1aae0f5656b28d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - - Templates used without the scaffolder include `nimbus.json` with the reviewed Nimbus version, so their builds no longer fail with "Nimbus has no reviewed upgrade baseline".
  - npm, yarn, and bun sites no longer include `pnpm-workspace.yaml`.
  - Yarn sites get a `.yarnrc.yml` with `nodeLinker: node-modules`. Before, Yarn 2+ installed in Plug'n'Play mode, and the site failed to build or start the dev server.
  - Unknown `--content` and `--package-manager` values are rejected with the valid choices. Before, a typo such as `--package-manager pnmp` scaffolded a site with no install and still printed "Done".
  - Without a terminal, the scaffolder lists every question it can't ask, each with the flag that answers it, and suggests `--yes`, instead of failing with `uv_tty_init returned EINVAL`. Flags that answer every question, including `--git` or `--no-git`, work without `--yes`.
  - The starter's `AGENT.md` points at the `Icon` component the starter uses, `@cloudflare/nimbus-docs/components/Icon.astro`, instead of `astro-icon`, and at `@cloudflare/nimbus-docs/content` for the docs schema. Its commands use `npx @cloudflare/nimbus-docs`, which runs the project's installed version with any package manager.
  - The starter's Getting Started page shows the create command.

- [#178](https://github.com/cloudflare/nimbus/pull/178) [`7d606e3`](https://github.com/cloudflare/nimbus/commit/7d606e3237907d632c525c61f20b4747405cafe2) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - **Behavior changes**

  - A failed dependency install exits `1`. The scaffolder keeps the project and prints the commands that finish the setup. Before, it printed "Done" and exited `0`, so CI treated the site as ready.
  - Unknown flags, such as `--output server`, stop the scaffolder with the list of valid flags. Before, they were ignored and the site was scaffolded without them.
  - `--git` with `--no-git`, and `--deploy` with `--adapter`, stop the scaffolder. Before, `--no-git` won and `--deploy` was ignored with a warning.
  - A second directory argument stops the scaffolder. A leading `--`, as pnpm passes it through, is accepted, so `pnpm dlx … -- my-docs --yes` no longer ignores `--yes`.

  **First run**

  - `yarn dlx` with Yarn 2+ can scaffold from a PR preview. Yarn now extracts the package instead of keeping it in a zip, where the preview's bundled templates couldn't be read.
  - Pressing Enter at the directory prompt uses `my-docs`, as shown. Before, it failed with "Directory is required".
  - bun's install output no longer shows in the scaffolder's output, and "Next steps" no longer has an empty line where the install command would be. An install's own output shows only when it fails.
  - The empty starter ships one home page, `src/content/docs/index.mdx`, so its first `nimbus-docs check` no longer warns about a duplicate route at `/`. Before, a landing page shadowed it and linked to pages the empty starter doesn't have.
  - The starter's home page links to its pages through their entries, so the links follow `trailingSlash` and a card whose page you delete disappears instead of linking to a 404.
  - The starter's `AGENT.md` says to set `site` before running `check` in a loop, and ends the loop when only fixes that need input remain, so an agent no longer loops on the placeholder `site`. It also says components can be imported in the `.mdx` file that uses them instead of registered.

- Updated dependencies [[`adb8efe`](https://github.com/cloudflare/nimbus/commit/adb8efe86094b0a8b7f00df1805edc3e2a8b04d5), [`41376dd`](https://github.com/cloudflare/nimbus/commit/41376dd5bf85355170ee2591b70beca6d7a3d228), [`fd53431`](https://github.com/cloudflare/nimbus/commit/fd5343134338ddd632a36febce6a7a14772f8ea0), [`6637381`](https://github.com/cloudflare/nimbus/commit/6637381ee43a39672fadc040dbe33aecf637393d), [`ae346f0`](https://github.com/cloudflare/nimbus/commit/ae346f060e98db1320352703998fbdfd10eb8dcb)]:
  - @cloudflare/nimbus-docs@0.15.1

## 0.7.7

### Patch Changes

- [#165](https://github.com/cloudflare/nimbus/pull/165) [`05efc7a`](https://github.com/cloudflare/nimbus/commit/05efc7ab365d2c3bec3f5fb457110e64a739e093) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The API reference components show whether a request body is required, and its description, beside the request body heading. A response with several media types shows one body per media type, each labeled with its type and with its own example, in the same stacked layout as additional request bodies. `ApiFieldList` accepts optional `required` and `descriptionHtml` props for this.

- [#164](https://github.com/cloudflare/nimbus/pull/164) [`b8f4d05`](https://github.com/cloudflare/nimbus/commit/b8f4d05b90e208c841d8cbd62d927985695e301b) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The starter's page route takes `markdownUrl` and `ogImageUrl` from `getDocsPage()`, its OG route builds cards from `getOgImagePages()`, and its three `llms.txt` routes call `llmsRoute()`, `llmsFullRoute()`, and `llmsSectionRoute()`. `src/utils/agent-endpoint-response.ts` is removed. Built output is unchanged.

- [#161](https://github.com/cloudflare/nimbus/pull/161) [`b45ca22`](https://github.com/cloudflare/nimbus/commit/b45ca22fc603b96beddc7ff9114d0cfba1f7d84f) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The starter's `src/pages/[...slug]/index.md.ts` and `index.mdx.ts` routes now use `markdownRoute()` and `markdownSourceRoute()`, so they serve the Markdown and source versions of every collection. Generated files are unchanged.

- Updated dependencies [[`982a47d`](https://github.com/cloudflare/nimbus/commit/982a47ddbc23d899e71770804c3facf757ae15a4), [`c26b52b`](https://github.com/cloudflare/nimbus/commit/c26b52bb47ebf6590bbecb810354c702b6deb8f5), [`05efc7a`](https://github.com/cloudflare/nimbus/commit/05efc7ab365d2c3bec3f5fb457110e64a739e093), [`2223c45`](https://github.com/cloudflare/nimbus/commit/2223c458917e5fcbdd3f4b8e2382d1ff22e1df36), [`9eef696`](https://github.com/cloudflare/nimbus/commit/9eef696ec6c4b0d4afcda983eb2e9080bfd90019), [`b8f4d05`](https://github.com/cloudflare/nimbus/commit/b8f4d05b90e208c841d8cbd62d927985695e301b), [`b45ca22`](https://github.com/cloudflare/nimbus/commit/b45ca22fc603b96beddc7ff9114d0cfba1f7d84f)]:
  - @cloudflare/nimbus-docs@0.15.0

## 0.7.6

### Patch Changes

- [#157](https://github.com/cloudflare/nimbus/pull/157) [`cde0751`](https://github.com/cloudflare/nimbus/commit/cde0751aae4002677c995d137c4f74d20e1e8595) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Render authored OpenAPI request examples as selectable examples in API reference pages and generated Markdown.

- [#154](https://github.com/cloudflare/nimbus/pull/154) [`f9aecd8`](https://github.com/cloudflare/nimbus/commit/f9aecd84b54037f22daa636857bdd139f52d904d) Thanks [@sansynx](https://github.com/sansynx)! - Keep footnote targets visible below the sticky header when following note and return links.

- Updated dependencies [[`08b963b`](https://github.com/cloudflare/nimbus/commit/08b963b1f0ce9e0243713a35d37df5f08b0c918f), [`cde0751`](https://github.com/cloudflare/nimbus/commit/cde0751aae4002677c995d137c4f74d20e1e8595), [`9f024b0`](https://github.com/cloudflare/nimbus/commit/9f024b00bd26bdc412557284d31cfb3260d19718)]:
  - @cloudflare/nimbus-docs@0.14.2

## 0.7.5

### Patch Changes

- Updated dependencies [[`22ae398`](https://github.com/cloudflare/nimbus/commit/22ae398f5c5e7dba1b0e97ba392d716528765987), [`dc9e3ff`](https://github.com/cloudflare/nimbus/commit/dc9e3ffb6dd872345b3dd1db40c7b8c826004100)]:
  - @cloudflare/nimbus-docs@0.14.1

## 0.7.4

### Patch Changes

- [#129](https://github.com/cloudflare/nimbus/pull/129) [`3fd7d15`](https://github.com/cloudflare/nimbus/commit/3fd7d15581feedf1799735b3c71d54ee394b88d1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add a versioned breaking-change manifest, explicit reviewed upgrade baselines, agent-readable migration plans, shared `check` and `outdated` diagnostics, safe starter drift updates, starter agent upgrade guidance, and automatic migration guidance during Astro configuration.

- [#122](https://github.com/cloudflare/nimbus/pull/122) [`4b51ebb`](https://github.com/cloudflare/nimbus/commit/4b51ebbab227449e271bbe5a627ecd796c1c9e02) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Allow user-owned Astro pages and scaffolded Markdown and `llms.txt` endpoints to use native rendering semantics while retaining entrypoint-aware checks for active Nimbus contracts and composing with unrelated integration routes. These dynamic endpoints now resolve their payloads when rendered on request. Endpoint helpers now live at `@cloudflare/nimbus-docs/agent-endpoints`; the existing `@cloudflare/nimbus-docs/publication` entrypoint remains supported. Sub-path sitemaps now list the deployment root once.

- [#141](https://github.com/cloudflare/nimbus/pull/141) [`7790b7c`](https://github.com/cloudflare/nimbus/commit/7790b7c56d7cde72cdf8f05286f2313dd3ab95d8) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Reduce repeated API field-icon markup by sharing SVG paint settings in the existing field-list stylesheet. Preserve icon shapes, field content, links, and disclosure behavior. Existing sites can apply the owned component and stylesheet changes together; framework upgrades do not overwrite owned files.

- [#139](https://github.com/cloudflare/nimbus/pull/139) [`ea8cd46`](https://github.com/cloudflare/nimbus/commit/ea8cd46ae8f3a607881f7b744f1a604305e59980) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Render MDX admonitions with Sätteri's native directive parser, preserving nested
  content, code examples, plain titles, aliases, and scoped opt-outs. Use
  `markdown.mdastPlugins` and `markdown.hastPlugins` for native extensions.
  Explicit incompatible processors must disable Nimbus admonitions, while Astro
  MDX options continue to pass through unchanged. Native admonitions now apply to
  `.mdx` only; review existing admonition directives in `.md` files. Astro 7.2.6
  or newer is required.

- [#137](https://github.com/cloudflare/nimbus/pull/137) [`728e753`](https://github.com/cloudflare/nimbus/commit/728e7536600e3e46f5ac9541291c70204f6d2d84) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Update generated projects to Astro 7.2.8 and align the Node adapter with Astro's updated runtime API.

- [#140](https://github.com/cloudflare/nimbus/pull/140) [`a6ccf99`](https://github.com/cloudflare/nimbus/commit/a6ccf9902c7068166483edfa845da0f6189909d3) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Reserve the desktop API code-rail column before streamed rail HTML arrives, preventing the main content from shifting sideways. Preserve mobile stacking, no-rail layouts, and custom rail width. Existing sites can copy the updated owned ApiLayout component if desired; updating the framework does not overwrite it. This prevents layout shift without making the rail arrive sooner.

- Updated dependencies [[`3fd7d15`](https://github.com/cloudflare/nimbus/commit/3fd7d15581feedf1799735b3c71d54ee394b88d1), [`4b51ebb`](https://github.com/cloudflare/nimbus/commit/4b51ebbab227449e271bbe5a627ecd796c1c9e02), [`5343933`](https://github.com/cloudflare/nimbus/commit/53439333949669b03cf9d66df0ee2bb0a2b0e636), [`3f7c16a`](https://github.com/cloudflare/nimbus/commit/3f7c16a45b3178c1fbd66e09a0c4375e690feec9), [`ea8cd46`](https://github.com/cloudflare/nimbus/commit/ea8cd46ae8f3a607881f7b744f1a604305e59980), [`728e753`](https://github.com/cloudflare/nimbus/commit/728e7536600e3e46f5ac9541291c70204f6d2d84)]:
  - @cloudflare/nimbus-docs@0.14.0

## 0.7.3

### Patch Changes

- [#119](https://github.com/cloudflare/nimbus/pull/119) [`bd179bb`](https://github.com/cloudflare/nimbus/commit/bd179bbe65f1c09d4375ce189865fdee90d543d7) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Index API response coordinates for direct citations, and keep scaffold progress readable in non-interactive terminals. Emit canonical trailing slashes for API navigation links.

- Updated dependencies [[`e6fb2b1`](https://github.com/cloudflare/nimbus/commit/e6fb2b15c2f2a2227276fcc61baa71d21cc5d3fb), [`f4d0d78`](https://github.com/cloudflare/nimbus/commit/f4d0d7879a6b3564147efbed810ea56dce0c7ec9), [`bd179bb`](https://github.com/cloudflare/nimbus/commit/bd179bbe65f1c09d4375ce189865fdee90d543d7)]:
  - @cloudflare/nimbus-docs@0.13.1

## 0.7.2

### Patch Changes

- [#114](https://github.com/cloudflare/nimbus/pull/114) [`3c0d794`](https://github.com/cloudflare/nimbus/commit/3c0d7940e50792acc6b1781e0c099026d60dbf1d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Generate deterministic Markdown versions for every public page, prepared MDX source versions for authored pages, `llms.txt` indexes, `llms-full.txt`, and merged partial headings at build time. Request-rendered pages now consume compact prepared heading data, and custom component transforms and partial resolvers are configured through `markdown.componentMap` and `markdown.partialResolver`. Worker bundles no longer include partial-expansion parsers. Calls to `renderEntryAsMarkdown` or `getEntryMarkdown` that still pass `<Render>` partials now fail instead of attempting runtime expansion; migrate custom Markdown routes to the prepared helpers exported by `@cloudflare/nimbus-docs/build`.

  Rename prepared publication APIs without compatibility aliases: `TwinSurface` becomes `PreparedMarkdownSurface`, `PreparedTwin*` becomes `PreparedMarkdown*`, `PreparedCorpus*` becomes `PreparedLlms*`, `getPreparedTwin*` becomes `getPreparedMarkdown*`, `getPreparedCorpus*` becomes `getPreparedLlms*`, and `renderCorpusMarkdown` becomes `renderLlmsFullMarkdown`. Move integration customization from `twins.componentMap` and `twins.partialResolver` to `markdown.componentMap` and `markdown.partialResolver`.

  Keep framework assets, metadata, starter navigation, and generated API links inside Astro's configured deployment base path. Replace the removed `withBaseRoute` runtime export with `withBase`; site-relative inputs to `withBase` must be logical, unbased paths.

  Keep generated `.nimbus` build data out of source control, deduplicate sitemap roots on subpath deployments, and advertise prepared MDX source responses as `text/mdx` consistently across static and request rendering.

- Updated dependencies [[`3c0d794`](https://github.com/cloudflare/nimbus/commit/3c0d7940e50792acc6b1781e0c099026d60dbf1d)]:
  - @cloudflare/nimbus-docs@0.13.0

## 0.7.1

### Patch Changes

- [#106](https://github.com/cloudflare/nimbus/pull/106) [`2c08dce`](https://github.com/cloudflare/nimbus/commit/2c08dce58a3799e59b3c408b6e273112e9189556) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Install `@cloudflare/nimbus-docs` as a runtime dependency so the CLI can load its adapter helpers.

## 0.7.0

### Minor Changes

- [#93](https://github.com/cloudflare/nimbus/pull/93) [`43c161a`](https://github.com/cloudflare/nimbus/commit/43c161a993385c9fd121c2732b0fa37a6d74175d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add first-party OpenAPI reference support to Nimbus.

  - Configure local or inline OpenAPI specs as routed, version-aware collections with operations, schemas, tags, webhooks, generated samples, and every declared request-body media type.
  - Install an editable `api-layout` UI that shares Nimbus's docs shell, navigation, breadcrumbs, banners, mobile behavior, and deep-linkable field and code-sample controls. The copied `ApiFieldList` field iterator is explicitly typed so the scaffolded UI type-checks cleanly under a consumer's strict TypeScript.
  - Publish per-page Markdown, agent indexes, corpus entries, coordinate manifests, and `api.ref:` citations across local and cross-site documentation.
  - Harden generated-consumer delivery with exact registry dependencies, working pnpm installs from scaffold roots, and base-aware canonical, Markdown, sitemap, and agent URLs through the new public `withBase` helper.
  - Control how operation pages are addressed, and stay resilient to messy specs. By default, operations that lack a usable `operationId` no longer abort the build — they warn and fall back to a path-derived coordinate, so real-world specs (e.g. Cloudflare's `brand-protection` operations) build; set `api[].requireOperationId: true` on specs you own to keep that fatal, while route-hostile paths and coordinate collisions stay fatal regardless. For readable, path-derived URLs, opt into the `resource-action-v1` route convention: set `api[].routes: { convention: "resource-action-v1" }` (per version in a family) to derive slugs like `charges/list` from an operation's method and path, decoupled from `operationId` so route-hostile identifiers no longer poison URLs. Trim shared bases with `stripPathPrefixes` (e.g. `["/v1"]`), pin individual pages with an `operations` (`operationId` → slug) map, and inspect how each slug resolved (`override` / `derived` / `fallback`) via the new `getApiRouteProvenance` export. Derivation collisions, reserved-route segments, unused overrides, cross-version slug drift, and unknown config keys (e.g. a `stripPrefixes` typo for `stripPathPrefixes`) are reported with pointed messages; the default (no `routes`) keeps the legacy `operationId` slugs unchanged.

- [#103](https://github.com/cloudflare/nimbus/pull/103) [`f372a4e`](https://github.com/cloudflare/nimbus/commit/f372a4eff6efa0e83706a6a9a840531b2ec0796d) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add a `--adapter <vercel|node|netlify|cloudflare>` scaffold flag for server output.

  Passing `--adapter` selects `output: "server"` and wires the chosen adapter at scaffold time: it flips the generated `astro.config` at the `// nimbus:adapter` marker, appends the adapter's platform build dir to `.gitignore`, and for Cloudflare writes a server `wrangler.jsonc`. Node scaffolds include a production `start` script. `--deploy` is ignored with `--adapter` (server output owns its target). Config discovery follows Astro's own resolution order and supported set (`.mjs`/`.js`/`.ts`/`.mts`), matching the `nimbus-docs add adapter-*` opt-in. Copied templates are rejected if they contain symlinks so transformations cannot escape the project root.

  Static scaffolds now preserve the `// nimbus:adapter` marker so the later `nimbus-docs add adapter-*` opt-in can reliably rewrite generated projects.

  Reject destinations whose existing symlinked parent resolves outside the current directory, quote paths with spaces in next-step commands, and keep generated components compatible with adapter-defined `Astro.locals` types.

- [#104](https://github.com/cloudflare/nimbus/pull/104) [`862df4a`](https://github.com/cloudflare/nimbus/commit/862df4ac2786fbc46e0e40a5517c27f4dc39e8da) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Add Cloudflare request rendering for canonical content collections.

  Nimbus now supports collection-level build and request rendering policies with validated defaults and per-collection overrides. Request-rendered prose and API routes use response-aware page helpers, prepared API models, request-safe partial headings, 404 responses, and build-derived syntax-highlighting assets without shipping source OpenAPI specs to Workers. Cloudflare server scaffolds enable request rendering by default, and generated pnpm configuration installs Satteri's WASI fallback alongside the current architecture.

  Preserve sitemap, Pagefind, Markdown, and agent-index discovery for request-rendered routes. Pin the tested sitemap integration, clean up synthetic Pagefind staging files transactionally, and generate cross-collection Open Graph images in new starters.

### Patch Changes

- [#89](https://github.com/cloudflare/nimbus/pull/89) [`deddca5`](https://github.com/cloudflare/nimbus/commit/deddca54d0fe98f17dee0056e6b7d84159aaa808) Thanks [@sansynx](https://github.com/sansynx)! - Remove the deprecated `baseUrl` option from generated TypeScript configuration so Nimbus sites continue to pass type checks on TypeScript 6 while preserving the `@/` import alias.

- [#99](https://github.com/cloudflare/nimbus/pull/99) [`2965d9f`](https://github.com/cloudflare/nimbus/commit/2965d9ff95bc06a90dee6eaf1e7cc7383fee36e1) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Guard the `PackageManagers` restore script's `textContent` access with optional chaining so the starter passes a strict `astro check` (part of the CJK/type-safety fixes).

## 0.6.6

### Patch Changes

- [#86](https://github.com/cloudflare/nimbus/pull/86) [`b4b0dc3`](https://github.com/cloudflare/nimbus/commit/b4b0dc3b8746bd148b82eca458fbc5a1f500acd7) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Starter accessibility, layout-stability, and no-flash navigation fixes:

  - Skip link now lands focus — `<main>` gets `id="main-content"` and `tabindex="-1"` on the 404, home, and docs layouts.
  - Closed sidebar groups leave the tab order (`inert`), including the pre-hydration restore path.
  - "On this page" no longer reflows when an item becomes active (width-reserving ghost).
  - Focus rings no longer flash on first focus (base-layer outline default so the ring color/width/offset never animate).
  - Client-side navigation via `<ClientRouter />` with a blocking (`is:inline`) theme bootstrap to remove the first-paint theme flash, a page-content view transition, and a navigation-safe sidebar-state restore that keeps the active item visible.

## 0.6.5

### Patch Changes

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

- [#70](https://github.com/cloudflare/nimbus/pull/70) [`b9620bc`](https://github.com/cloudflare/nimbus/commit/b9620bc475f9dfb0d92b6bd12c5a441d1c5bc599) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix search dialog results not scrolling. The results wrapper now lays out as a
  flex column, so the results list gets a bounded height and its `overflow-y-auto`
  engages — long result sets scroll within the dialog instead of being clipped,
  while the search input stays in view above the scroll region.

- [#71](https://github.com/cloudflare/nimbus/pull/71) [`4d6815f`](https://github.com/cloudflare/nimbus/commit/4d6815f3969f6a465e7549c663c579d699bd6492) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Make pkg.pr.new preview builds scaffold from bundled PR templates and pin generated projects to the matching `@cloudflare/nimbus-docs` preview.

  Generated starters are now pinned to the verified Astro 7.0.x line while the upstream Astro 7.1.x static build regression is open.

## 0.6.4

### Patch Changes

- [#64](https://github.com/cloudflare/nimbus/pull/64) [`d551fa2`](https://github.com/cloudflare/nimbus/commit/d551fa23ca3031b599654210da82a4f75685a680) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Stop shipping the `.nimbus/` build directory into scaffolded projects

  `.nimbus/` holds build artifacts materialized by `astro build` (`routes.json`, `lint.json`). It had leaked into the starter source and was being copied into new projects, so a freshly scaffolded app carried stale route and lint truth from the template rather than its own. `.nimbus` is now excluded by both the template-copy script and the runtime scaffolder, and removed from the starter source; a new project starts with no build artifacts and generates its own on first build.

- [#64](https://github.com/cloudflare/nimbus/pull/64) [`e1e4e8d`](https://github.com/cloudflare/nimbus/commit/e1e4e8d313952ffb197eb31f0a63983e93d20adc) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Point the scaffolded AGENT.md at `nimbus-docs check`

  The generated `AGENT.md` now documents the one-command model: a "Check it builds" row in the actions table (env + structure + authoring + types), and an "Audit this site" section that leads with `nimbus-docs check --json` before the manual walk of what `check` doesn't cover yet (route-file existence, registry hygiene, AI surface, post-build search, Cloudflare config).

  It teaches an agent the honest result contract: the primary signals are `status` (passed|failed|partial) and `readiness` (buildable|blocked|unknown), with `ok` kept only for back-compat; a check that couldn't be evaluated yet (e.g. types before a build) is a `note` under `scopes[].notes[]` — never a finding, never a `fix` — so the fix loop terminates on `status !== "failed" && summary.fixable === 0` rather than spinning on a coverage gap it cannot repair.

## 0.6.3

### Patch Changes

- [#55](https://github.com/cloudflare/nimbus/pull/55) [`a986d61`](https://github.com/cloudflare/nimbus/commit/a986d61f1511bbe3c8faee9538157c212bd812a0) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - The scaffolded starter's header now matches the Nimbus site. The mobile menu (hamburger) button moved from the left of the header to the right, alongside the theme toggle. The search trigger stays reachable on mobile: it previously used `hidden sm:flex` and disappeared entirely below the `sm` breakpoint, leaving phones with no way to search — it now renders as a compact magnifying-glass icon button on small screens and expands to the full "Search ⌘K" control from `sm` up (the ⌘K hint is hidden on mobile).

- [#55](https://github.com/cloudflare/nimbus/pull/55) [`6881e4e`](https://github.com/cloudflare/nimbus/commit/6881e4e7fcec5ac7fd354d1ff31ef6345d9948aa) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Markdown tables in the scaffolded starter now round their outer corner cells to match the table's `0.75rem` border-radius. Because the table uses `border-collapse: separate`, the corner cell backgrounds — most visibly the muted `<thead>` fill — previously kept square corners that poked past the rounded table border. The first/last `<th>` in the header and the first/last `<td>` in the last body row now carry the matching `border-top-left`/`border-top-right`/`border-bottom-left`/`border-bottom-right` radius, so the fill clips cleanly to the border. Scoped to `:not([class])` authored markdown tables, so component-owned tables are untouched.

## 0.6.2

### Patch Changes

- [#42](https://github.com/cloudflare/nimbus/pull/42) [`8e4e210`](https://github.com/cloudflare/nimbus/commit/8e4e21081a77fff3779fad559b9e82149fa97a66) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Scaffolded projects now include a committed `nimbus.json` — a CLI-managed record of the `create-nimbus-docs` version, the `templates-v*` tag, the install root, and (as you `nimbus-docs add`) each installed component's provenance. Starter components also get an API-consistency pass: `type`→`variant` on Banner/Callout, `VersionPicker`→`VersionSwitcher`, hydration moved out of inline scripts into `.client.ts` files via the `mount()` primitive, and a single `getRouteFlags` layout-flag helper. The scaffolded `AGENT.md` now documents the `outdated` / `diff` / `add --overwrite` upgrade flow.

- [#34](https://github.com/cloudflare/nimbus/pull/34) [`b8a1235`](https://github.com/cloudflare/nimbus/commit/b8a12359835666b9ec698fd76cda05d6915bc11b) Thanks [@mvvmm](https://github.com/mvvmm)! - Bump for the `@cloudflare/nimbus-docs` minor in this release (full glob support for `ignore` in `internal-link`/`image-ref`) — no starter-source changes.

## 0.6.1

### Patch Changes

- [#32](https://github.com/cloudflare/nimbus/pull/32) [`a6491c8`](https://github.com/cloudflare/nimbus/commit/a6491c82ac78be346baaf9e4fd949a740b2bd5ac) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix a batch of UI stress-sweep defects in the starter components:

  - **TOC scroll-spy** no longer desyncs when a heading slugs to an empty id (e.g. an emoji-only `## 🎉`). The active-heading index now stays aligned with the full link/rail set instead of a resolvable-only subset, so every section below an unresolvable heading highlights correctly.
  - **Mobile sidebar** hamburger survives client-side navigation — the toggle re-binds on `astro:page-load` and tears down on `astro:before-swap` (via `mount()`), fixing a dead button after the first view transition, with the scroll lock balanced on a mid-open swap.
  - **Dialog** content taller than the cap now scrolls inside the panel (`overflow-y-auto`) so the close button stays reachable.
  - **Banner** long unbroken strings (including the framework deprecation banner's version URL) wrap instead of overflowing.
  - **PackageManagers** blocks with identical props on one page now get unique, incremental-build-stable DOM ids (per-page counter), fixing duplicate `id`/`aria-controls`.
  - Dev-only warnings: `<Steps>` around a bullet list, and duplicate labels within a `<Tabs syncKey>` group.

## 0.6.0

### Minor Changes

- [#27](https://github.com/cloudflare/nimbus/pull/27) [`1ebfb6c`](https://github.com/cloudflare/nimbus/commit/1ebfb6ccb275aee75d2c39b55407dcf731e4e142) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Align the sidebar, add a mobile "On this page" TOC, and tighten the docs layout's mobile and horizontal-overflow handling.

  - **Sidebar + TOC:** the sidebar filter gains a `press / to focus` kbd hint and a `placeholder` prop; sidebar groups render an optional leading icon (from `sidebar.group.icon`); and a sticky native-`<select>` "On this page" TOC now appears under the page title on viewports below `xl`, where the desktop TOC rail hides.
  - **Mobile sidebar drawer:** the drawer no longer dims or blurs the page — it slides in over a transparent overlay so the page copy stays readable, with a hairline edge instead of a shadow. Both the drawer panel and the desktop sidebar now paint their own background and contain overscroll, fixing a "no background" flash on fast/momentum scroll.
  - **Tabs:** a tab strip wider than its column now scrolls horizontally (scrollbar hidden) instead of leaking past the page width, and the active tab is scrolled into view on activate/restore.
  - **Prose:** long unbroken tokens (URLs, hashes) wrap within the content column via `overflow-wrap: break-word` instead of overflowing the page; code blocks and wide tables keep their own scroll handling.

## 0.5.2

### Patch Changes

- [#24](https://github.com/cloudflare/nimbus/pull/24) [`52d5a0c`](https://github.com/cloudflare/nimbus/commit/52d5a0c7308fbc6e9c45a1fb64e0efa1ea469a31) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fix scaffolded starter behavior across client-side navigations and add a 404 page.

  - Re-run component initializers on `astro:page-load` so interactive components (code groups, dialogs, popovers, file trees, search) keep working after ClientRouter/view-transition navigations.
  - Scope the search dialog's global key handler to a module variable instead of an `<html>` attribute, preventing a duplicate `Cmd+K` handler from stacking on each navigation.
  - Mark inline SVG icons with `is:inline` so they render reliably.
  - Ship a default `404.astro` page in the starter.

## 0.5.1

### Patch Changes

- [#22](https://github.com/cloudflare/nimbus/pull/22) [`7ec9715`](https://github.com/cloudflare/nimbus/commit/7ec9715802bda52f235f6c78ce06383a6ede365a) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Republish with npm provenance attestations. Supersedes 0.6.0 / 0.5.0, which published without provenance and before the repo was public.

## 0.5.0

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

## 0.4.1

### Patch Changes

- [#16](https://github.com/cloudflare/nimbus/pull/16) [`479349b`](https://github.com/cloudflare/nimbus/commit/479349bffd5ee2f13d413322677bcb4982e4eb85) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Templates now pin nimbus-docs 0.5.0

  Scaffolds pin `nimbus-docs` at the minor they were generated against, so this
  CLI re-releases to ship templates on 0.5.0 — which drops the built-in
  incremental-build cache (the `incrementalBuilds` option, the `partialResolver`
  hook, and `nimbus-docs clean`). New scaffolds use a plain `astro build`; Astro
  7's native incremental building applies without any Nimbus opt-in.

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

- [`bd5411f`](https://github.com/cloudflare/nimbus/commit/bd5411f30ec793709470a0a956c07c3b321bd335) Thanks [@MohamedH1998](https://github.com/MohamedH1998)! - Fetch templates at scaffold time from a tag-pinned source (giget)

  The CLI no longer bundles templates in its npm tarball. Templates are downloaded
  when you scaffold, pinned to the release tag matching the CLI's own version
  (`create-nimbus-docs@0.2.0` fetches `templates-v0.2.0`) — reproducible forever,
  and old CLI versions are unaffected by new releases. Adds `--template-dir <path>`
  for fully offline scaffolding, and actionable errors for offline / missing-tag /
  rate-limited (403) fetches that name the tag tried, `GIGET_AUTH`, and
  `--template-dir`.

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
