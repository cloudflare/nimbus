/** Wires each API field group: expand/collapse-all + hash deep-linking. A row's
 *  { n properties } toggle is its <details>' own <summary> and needs no script. */

import { mount, initDisclosureGroup } from "@cloudflare/nimbus-docs/client";

mount("[data-api-section]", (root) => {
  const instance = initDisclosureGroup({
    root,
    toggleAll: root.querySelector<HTMLElement>("[data-api-toggle-all]"),
    deepLink: true,
  });
  return () => instance.destroy();
});

// Touch screens have no hover to reveal a field's anchor: tapping its name does.
const touch = matchMedia("(hover: none)");
document.addEventListener("click", (event) => {
  if (!touch.matches) return;
  const item = (event.target as Element).closest?.(".fl-name")?.closest(".fl-item");
  item?.toggleAttribute("data-anchor-shown");
});
