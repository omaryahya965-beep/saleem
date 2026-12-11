import { canSeePage, isActive, type NavGroup, type NavInput, type NavKey } from "./navModel";

/**
 * The shell's route guard (R17): may the page that `pathname` belongs to (`pageForPath`) be rendered?
 *
 * - Unchanged rule: the page is one of the role's navigation items (platform admin pages count as one).
 * - R17 addition: a page with no item of its own is allowed when `canSeePage` permits it AND the path sits under an
 *   item's `match` list. The personal «إعلاناتي» item lists /archive, so the personal archive (reached from that page)
 *   opens; an organisation's /archive stays blocked because canSeePage denies it. Nothing canSeePage denies opens.
 */
export function pageAllowed(
  page: NavKey,
  pathname: string,
  groups: NavGroup[],
  input: Omit<NavInput, "orgId">,
): boolean {
  const items = groups.flatMap((g) => g.items);
  if (items.some((i) => i.key === page || (page === "adminMetrics" && i.key.startsWith("admin"))))
    return true;
  return canSeePage(page, input) && items.some((i) => isActive(i, pathname));
}
