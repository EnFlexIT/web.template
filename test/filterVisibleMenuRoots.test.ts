import {
  filterVisibleMenuRoots,
} from "../src/template/navigation/filterVisibleMenuRoots";

import type {
  MenuTree,
} from "../src/template/state/navigation/menuSlice";

function createRoot(
  id: number,
  children: MenuTree[] = [],
): MenuTree {
  return {
    val: {
      menuID: id,
      caption: `Menu ${id}`,
      position: 1,
      Screen: undefined,
    },
    children,
  };
}

describe("filterVisibleMenuRoots", () => {
  const roots: MenuTree[] = [
    createRoot(100, [
      createRoot(101),
      createRoot(102),
    ]),
    createRoot(200, [
      createRoot(201),
    ]),
    createRoot(300),
  ];

  it("keeps all permitted roots", () => {
    const result = filterVisibleMenuRoots(
      roots,
      () => true,
    );

    expect(result).toEqual(roots);
  });

  it("excludes a denied root and its descendants", () => {
    const result = filterVisibleMenuRoots(
      roots,
      id => id !== 200,
    );

    expect(
      result.map(root => root.val.menuID),
    ).toEqual([100, 300]);

    expect(JSON.stringify(result)).not.toContain(
      '"menuID":201',
    );
  });

  it("returns an empty list if every root is denied", () => {
    const result = filterVisibleMenuRoots(
      roots,
      () => false,
    );

    expect(result).toEqual([]);
  });

  it("does not mutate the original hierarchy", () => {
    const before = JSON.stringify(roots);

    filterVisibleMenuRoots(
      roots,
      id => id !== 100,
    );

    expect(JSON.stringify(roots)).toBe(before);
  });
});


describe("contextual header navigation", () => {
  const { getHeaderMenuPresentation } = jest.requireActual(
    "@/template/navigation/filterVisibleMenuRoots",
  ) as typeof import("@/template/navigation/filterVisibleMenuRoots");

  function node(
    menuID: number,
    parentID: number | undefined,
    isHeadMenu: boolean | undefined,
    children: import("@/template/state/navigation/menuSlice").MenuTree[] = [],
    position = menuID,
  ): import("@/template/state/navigation/menuSlice").MenuTree {
    return {
      val: {
        menuID,
        parentID,
        caption: String(menuID),
        position,
        isHeadMenu,
        Screen: undefined,
      },
      children,
    };
  }

  const docs = node(211, 21, false);
  const software = node(21, 2, false, [docs]);
  const hardware = node(22, 2, false);
  const products = node(2, undefined, true, [software, hardware]);
  const home = node(1, undefined, true);
  const sidebar = node(4, undefined, false);
  const legacy = node(5, undefined, undefined);

  const roots = [products, sidebar, home, legacy];

  it("sorts header roots by backend position", () => {
    const result = getHeaderMenuPresentation(roots, 211);
    expect(result.headerRoots).toEqual([home, products]);
  });

  it("selects only the children of the active header", () => {
    const result = getHeaderMenuPresentation(roots, 2);
    expect(result.activeHeaderRoot).toBe(products);
    expect(result.sidebarRoots).toEqual([software, hardware]);
  });

  it("resolves the header from a nested active menu", () => {
    const result = getHeaderMenuPresentation(roots, 211);
    expect(result.activeHeaderRoot).toBe(products);
    expect(result.sidebarRoots[0].children).toEqual([docs]);
  });

  it("returns an empty sidebar for a header without children", () => {
    const result = getHeaderMenuPresentation(roots, 1);
    expect(result.activeHeaderRoot).toBe(home);
    expect(result.sidebarRoots).toEqual([]);
  });

  it("preserves non-header and legacy roots outside header context", () => {
    const result = getHeaderMenuPresentation(roots, 4);
    expect(result.activeHeaderRoot).toBeUndefined();
    expect(result.sidebarRoots).toEqual([sidebar, legacy]);
  });

  it("does not restore excluded menu roots", () => {
    const result = getHeaderMenuPresentation([home, sidebar], 211);
    expect(result.activeHeaderRoot).toBeUndefined();
    expect(result.headerRoots).toEqual([home]);
    expect(result.sidebarRoots).toEqual([sidebar]);
  });

  it("does not mutate the original tree", () => {
    const before = JSON.stringify(roots);
    getHeaderMenuPresentation(roots, 211);
    expect(JSON.stringify(roots)).toBe(before);
  });
});
