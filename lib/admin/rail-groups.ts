import {
  navItemsInGroup,
  type AdminGroup,
  type PermittedKeys,
} from "@/lib/admin/registry";

/**
 * The rail's areas, which are not the registry's groups.
 *
 * The registry names eleven groups because that is how screens are authored;
 * the rail reads better as five areas, with Settings' six sections folded into
 * one "Vocabularies" row inside Site. Every registry group must land in exactly
 * one area -- `rail-groups.test.ts` holds that, since a group left out is a set
 * of screens no account can reach from the rail.
 *
 * Pure and free of the database, so the client rail and the server overview
 * both read it. The permitted set is the only input.
 */
export const RAIL_AREAS: { title: string; groups: AdminGroup[] }[] = [
  { title: "Content", groups: ["Blog", "Projects", "Guestbook", "Comments"] },
  { title: "About", groups: ["About"] },
  { title: "Open to work", groups: ["Open to work"] },
  { title: "Site", groups: ["Legal", "Site", "Settings"] },
  { title: "People", groups: ["Users", "Access"] },
];

export const VOCABULARIES_KEY = "vocabularies";

export type RailItem = {
  /** An entry key, or `vocabularies` for the folded Settings row. */
  key: string;
  label: string;
  href: string;
  /** Pathname prefixes that mark the row current. */
  matches: string[];
  singleton?: boolean;
  /** Set only on the vocabularies row: how many screens it stands for. */
  total?: number;
};

export type RailArea = { title: string; items: RailItem[] };

/** What this account may open, as areas of rows; empty areas are dropped. */
export function railAreas(permitted: PermittedKeys): RailArea[] {
  return RAIL_AREAS.map(({ title, groups }) => {
    const items: RailItem[] = [];
    const vocabularies: RailItem[] = [];
    let screens = 0;

    for (const group of groups) {
      for (const item of navItemsInGroup(group, permitted)) {
        if (group === "Settings") {
          screens += item.tabs?.length ?? 1;
          vocabularies.push({
            key: item.key,
            label: item.label,
            href: item.href,
            matches: [item.match],
          });
          continue;
        }
        items.push({
          key: item.key,
          label: item.label,
          href: item.href,
          matches: [item.match],
          singleton: item.singleton,
        });
      }
    }

    if (vocabularies[0]) {
      items.push({
        key: VOCABULARIES_KEY,
        label: "Vocabularies",
        href: vocabularies[0].href,
        matches: vocabularies.flatMap((row) => row.matches),
        total: screens,
      });
    }

    return { title, items };
  }).filter((area) => area.items.length > 0);
}

/** Whether a row is the screen the URL names. */
export function isCurrent(item: Pick<RailItem, "matches">, pathname: string): boolean {
  return item.matches.some((match) => pathname === match || pathname.startsWith(`${match}/`));
}
