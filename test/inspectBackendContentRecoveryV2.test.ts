import {
  inspectBackendContentRecoveryV2,
  type RecoveryInventoryEntryV2,
} from "../src/template/editor/adapters/inspectBackendContentRecoveryV2";

import {
  BackendContentOperationCoordinatorV2,
  type BackendContentOperationStatus,
} from "../src/template/editor/adapters/backendContentOperationCoordinatorV2";

function setup() {
  const coordinator =
    new BackendContentOperationCoordinatorV2();

  const scope = "server-a|generation-1";

  const token = coordinator.begin({
    scope,
    kind: "move",
    menuIds: [10, 20],
  })!;

  coordinator.markWriteStarted(token, scope);
  coordinator.finish(token, "uncertain");

  const status = coordinator.getStatus()!;

  const inventories: Record<
    number,
    RecoveryInventoryEntryV2[]
  > = {
    10: [
      { backendContentId: 42, position: 2 },
      { backendContentId: 41, position: 1 },
    ],
    20: [
      { backendContentId: 51, position: 1 },
    ],
  };

  const load = jest.fn(
    async (menuId: number) => inventories[menuId],
  );

  const params = {
    status,
    currentScope: scope,
    load,
    isCurrent: () => true,
  };

  return {
    coordinator,
    inventories,
    load,
    params,
    status,
  };
}

describe("Read-only backend content recovery V2", () => {
  it("reads both affected menus in order", async () => {
    const { params, load } = setup();

    const result =
      await inspectBackendContentRecoveryV2(params);

    expect(load.mock.calls).toEqual([[10], [20]]);

    expect(result.menus).toEqual([
      {
        menuId: 10,
        entries: [
          { backendContentId: 41, position: 1 },
          { backendContentId: 42, position: 2 },
        ],
      },
      {
        menuId: 20,
        entries: [
          { backendContentId: 51, position: 1 },
        ],
      },
    ]);
  });

  it("never releases the uncertain coordinator", async () => {
    const { params, coordinator } = setup();

    await inspectBackendContentRecoveryV2(params);

    expect(coordinator.getStatus()?.phase)
      .toBe("uncertain");

    expect(coordinator.isBlocked()).toBe(true);
  });

  it.each([
    "update",
    "create",
    "reorder",
    "remove",
  ] as const)(
    "inspects one menu for %s",
    async kind => {
      const { params, load } = setup();

      await inspectBackendContentRecoveryV2({
        ...params,
        status: {
          ...params.status,
          kind,
          menuIds: [10],
        },
      });

      expect(load.mock.calls).toEqual([[10]]);
    },
  );

  it("reads both menus for assign", async () => {
    const { params, load } = setup();

    await inspectBackendContentRecoveryV2({
      ...params,
      status: {
        ...params.status,
        kind: "assign",
      },
    });

    expect(load.mock.calls).toEqual([[10], [20]]);
  });

  it("rejects recovery while an operation is running", async () => {
    const { params, load } = setup();

    await expect(
      inspectBackendContentRecoveryV2({
        ...params,
        status: {
          ...params.status,
          phase: "running",
        },
      }),
    ).rejects.toThrow("not eligible");

    expect(load).not.toHaveBeenCalled();
  });

  it("rejects another session", async () => {
    const { params, load } = setup();

    await expect(
      inspectBackendContentRecoveryV2({
        ...params,
        currentScope: "other-session",
      }),
    ).rejects.toThrow("not eligible");

    expect(load).not.toHaveBeenCalled();
  });

  it("rejects lost authorization before reading", async () => {
    const { params, load } = setup();

    await expect(
      inspectBackendContentRecoveryV2({
        ...params,
        isCurrent: () => false,
      }),
    ).rejects.toThrow("stale");

    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    { menuIds: [] },
    { menuIds: [10] },
    { menuIds: [10, 10] },
    { menuIds: [0, 20] },
    { menuIds: [-1, 20] },
    { menuIds: [10, 20, 30] },
    { menuIds: [10, 1.5] },
  ])(
    "rejects malformed affected menus: %j",
    ({ menuIds }) => {
      const { params, load } = setup();

      return expect(
        inspectBackendContentRecoveryV2({
          ...params,
          status: {
            ...params.status,
            menuIds,
          },
        }),
      ).rejects.toThrow("menu scope").then(() => {
        expect(load).not.toHaveBeenCalled();
      });
    },
  );

  it("rejects an unknown operation kind", async () => {
    const { params, load } = setup();

    await expect(
      inspectBackendContentRecoveryV2({
        ...params,
        status: {
          ...params.status,
          kind: "unknown",
        } as unknown as BackendContentOperationStatus,
      }),
    ).rejects.toThrow("not eligible");

    expect(load).not.toHaveBeenCalled();
  });

  it("accepts empty menus", async () => {
    const { params, inventories } = setup();

    inventories[10] = [];

    const result =
      await inspectBackendContentRecoveryV2(params);

    expect(result.menus[0].entries).toEqual([]);
  });

  it("accepts contiguous zero-based positions", async () => {
    const { params, inventories } = setup();

    inventories[10] = [
      { backendContentId: 41, position: 0 },
      { backendContentId: 42, position: 1 },
    ];

    const result =
      await inspectBackendContentRecoveryV2(params);

    expect(result.menus[0].entries)
      .toEqual(inventories[10]);
  });

  it.each([
    {
      name: "duplicate IDs",
      entries: [
        { backendContentId: 41, position: 1 },
        { backendContentId: 41, position: 2 },
      ],
    },
    {
      name: "duplicate positions",
      entries: [
        { backendContentId: 41, position: 1 },
        { backendContentId: 42, position: 1 },
      ],
    },
    {
      name: "position gaps",
      entries: [
        { backendContentId: 41, position: 1 },
        { backendContentId: 42, position: 3 },
      ],
    },
    {
      name: "invalid start position",
      entries: [
        { backendContentId: 41, position: 4 },
      ],
    },
    {
      name: "negative position",
      entries: [
        { backendContentId: 41, position: -1 },
      ],
    },
    {
      name: "invalid content ID",
      entries: [
        { backendContentId: 0, position: 1 },
      ],
    },
  ])("rejects $name", async ({ entries }) => {
    const { params, inventories, load } = setup();

    inventories[10] = entries;

    await expect(
      inspectBackendContentRecoveryV2(params),
    ).rejects.toThrow(/recovery inventory/i);

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("stops after the first failed read", async () => {
    const { params, load, coordinator } = setup();

    load.mockRejectedValueOnce(
      new Error("Network unavailable"),
    );

    await expect(
      inspectBackendContentRecoveryV2(params),
    ).rejects.toThrow("Network unavailable");

    expect(load).toHaveBeenCalledTimes(1);
    expect(coordinator.isBlocked()).toBe(true);
  });

  it("does not return partial results after a failed second read", async () => {
    const { params, load, coordinator } = setup();

    load
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("Second read failed"));

    await expect(
      inspectBackendContentRecoveryV2(params),
    ).rejects.toThrow("Second read failed");

    expect(load).toHaveBeenCalledTimes(2);
    expect(coordinator.isBlocked()).toBe(true);
  });

  it("rejects authorization loss during a read", async () => {
    const { params, load } = setup();

    let current = true;

    load.mockImplementationOnce(async () => {
      current = false;

      return [];
    });

    await expect(
      inspectBackendContentRecoveryV2({
        ...params,
        isCurrent: () => current,
      }),
    ).rejects.toThrow("stale");

    expect(load).toHaveBeenCalledTimes(1);
  });

  it("copies inventories instead of exposing mutable source data", async () => {
    const { params, inventories } = setup();

    const result =
      await inspectBackendContentRecoveryV2(params);

    inventories[10][0] = {
      backendContentId: 999,
      position: 2,
    };

    expect(result.menus[0].entries).toEqual([
      { backendContentId: 41, position: 1 },
      { backendContentId: 42, position: 2 },
    ]);
  });

  it("snapshots affected menu IDs before awaiting", async () => {
    const { params, load } = setup();

    load.mockImplementationOnce(async () => {
      (params.status.menuIds as number[])[1] = 999;

      return [];
    });

    await inspectBackendContentRecoveryV2(params);

    expect(load.mock.calls).toEqual([[10], [20]]);
  });
});
