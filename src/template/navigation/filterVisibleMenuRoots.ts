import type {
  MenuTree,
} from "@/template/state/navigation/menuSlice";

/**
 * Selects menu roots that are allowed for the
 * current authentication and role context.
 *
 * A rejected root also excludes its descendants.
 *
 * This only controls frontend visibility.
 * Backend authorization remains mandatory.
 */
export function filterVisibleMenuRoots(
  roots: readonly MenuTree[],
  isEnabled: (menuID: number) => boolean,
): MenuTree[] {
  return roots.filter(root =>
    isEnabled(root.val.menuID),
  );
}


/**
 * Derives header and sidebar navigation from visible menu roots.
 * This is presentation only, not backend authorization.
 */
export function getHeaderMenuPresentation(
  visibleRoots: readonly MenuTree[],
  activeMenuId: number | undefined,
) {
  const isHeaderRoot = (root: MenuTree): boolean =>
    root.val.Screen === undefined &&
    root.val.parentID === undefined &&
    root.val.isHeadMenu === true;

  const headerRoots = visibleRoots
    .filter(isHeaderRoot)
    .sort(
      (a, b) =>
        (a.val.position ?? Number.MAX_SAFE_INTEGER) -
        (b.val.position ?? Number.MAX_SAFE_INTEGER),
    );

  const remainingRoots = visibleRoots.filter(
    root => !isHeaderRoot(root),
  );

  function containsMenu(
    node: MenuTree,
    menuId: number,
  ): boolean {
    return (
      node.val.menuID === menuId ||
      node.children.some(child => containsMenu(child, menuId))
    );
  }

  const activeHeaderRoot =
    activeMenuId === undefined
      ? undefined
      : headerRoots.find(
          root => containsMenu(root, activeMenuId),
        );

  return {
    headerRoots,
    remainingRoots,
    activeHeaderRoot,
    sidebarRoots: activeHeaderRoot
      ? activeHeaderRoot.children
      : remainingRoots,
  };
}
