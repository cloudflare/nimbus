export interface ComponentEntry {
  label: string;
  glyph: string;
  keywords: string;
  template?: string;
  placeholder?: string;
  item?: string;
  props?: readonly string[];
}

export const COMPONENTS: Record<string, ComponentEntry> = {
  Aside: {
    label: "Callout",
    glyph: "!",
    keywords: "callout aside note tip caution warning admonition",
    template: '<Aside type="note">\n  Write the note here.\n</Aside>',
    placeholder: "Write the note here.",
    props: ["title"],
  },
  Steps: {
    label: "Steps",
    glyph: "1→",
    keywords: "steps procedure how to sequence",
    template: '<Steps>\n  <Step title="First step">\n    Describe the first step.\n  </Step>\n  <Step title="Second step">\n    Describe the second step.\n  </Step>\n</Steps>',
    placeholder: "Describe the first step.",
    item: "Step",
  },
  Step: {
    label: "Step",
    glyph: "→",
    keywords: "step",
    template: '<Step title="New step">\n  Describe this step.\n</Step>',
    placeholder: "Describe this step.",
    props: ["title"],
  },
  CardGrid: {
    label: "Cards",
    glyph: "▤",
    keywords: "cards grid card links",
    template: '<CardGrid>\n  <Card title="First card">\n    Describe the first card.\n  </Card>\n  <Card title="Second card">\n    Describe the second card.\n  </Card>\n</CardGrid>',
    placeholder: "Describe the first card.",
    item: "Card",
  },
  Card: {
    label: "Card",
    glyph: "▭",
    keywords: "card",
    template: '<Card title="New card">\n  Describe this card.\n</Card>',
    placeholder: "Describe this card.",
    props: ["title"],
  },
  Tabs: {
    label: "Tabs",
    glyph: "⇥",
    keywords: "tabs tabbed panels",
    template: '<Tabs>\n  <TabItem label="First">\n    Content for the first tab.\n  </TabItem>\n  <TabItem label="Second">\n    Content for the second tab.\n  </TabItem>\n</Tabs>',
    placeholder: "Content for the first tab.",
    item: "TabItem",
  },
  TabItem: {
    label: "Tab",
    glyph: "⇥",
    keywords: "tab",
    template: '<TabItem label="New tab">\n  Content for this tab.\n</TabItem>',
    placeholder: "Content for this tab.",
    props: ["label"],
  },
  PackageManagers: {
    label: "Install command",
    glyph: "$",
    keywords: "install package managers npm pnpm yarn bun command",
    template: '<PackageManagers pkg="your-package" />',
  },
};

export const TEXT_HOLDERS: ReadonlySet<string> = new Set(
  Object.entries(COMPONENTS)
    .filter(([, entry]) => entry.placeholder && !entry.item)
    .map(([name]) => name),
);

export const PLACEHOLDERS: ReadonlySet<string> = new Set(
  Object.values(COMPONENTS).flatMap((entry) =>
    (entry.template ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("<")),
  ),
);

export const ITEM_PARENTS: Record<string, string> = Object.fromEntries(
  Object.entries(COMPONENTS)
    .filter(([, entry]) => entry.item)
    .map(([name, entry]) => [entry.item!, name]),
);

export const EDITABLE_PROPS: Record<string, readonly string[]> = Object.fromEntries(
  Object.entries(COMPONENTS)
    .filter(([, entry]) => entry.props?.length)
    .map(([name, entry]) => [name, entry.props!]),
);

export const INSERTABLE = ["Aside", "Steps", "CardGrid", "Card", "Tabs", "PackageManagers"] as const;
