import {
  executeBackendContentTransferV2,
  BackendContentTransferError,
  type ContentTransferMode,
} from "../src/template/editor/adapters/executeBackendContentTransferV2";

function inventory(ids: number[]) {
  return ids.map((backendContentId, index) => ({
    backendContentId,
    position: index + 1,
  }));
}

function setup(mode: ContentTransferMode = "move") {
  const originalSource = inventory([1, 42, 3]);
  const originalTarget = inventory([4, 5]);

  const backend = new Map([
    [10, inventory([1, 42, 3])],
    [20, inventory([4, 5])],
  ]);

  const load = jest.fn(async (menuId: number) => {
    const entries = backend.get(menuId);

    if (!entries) {
      throw new Error("Menu unavailable");
    }

    return entries.map(entry => ({ ...entry }));
  });

  const move = jest.fn(async () => {
    backend.set(10, inventory([1, 3]));
    backend.set(20, inventory([4, 42, 5]));
  });

  const assign = jest.fn(async () => {
    backend.set(20, inventory([4, 42, 5]));
  });

  const isCurrent = jest.fn(() => true);

  const params = {
    mode,
    sourceMenuId: 10,
    targetMenuId: 20,
    elementId: 42,
    position: 2,
    originalSource,
    originalTarget,
    load,
    move,
    assign,
    isCurrent,
  };

  return {
    params,
    backend,
    load,
    move,
    assign,
    isCurrent,
  };
}

describe("executeBackendContentTransferV2", () => {
  it("moves and verifies both affected menus", async () => {
    const f = setup();

    const result =
      await executeBackendContentTransferV2(f.params);

    expect(result.source).toEqual(inventory([1, 3]));
    expect(result.target).toEqual(inventory([4, 42, 5]));

    expect(f.move).toHaveBeenCalledTimes(1);

    expect(f.move).toHaveBeenCalledWith({
      elementId: 42,
      sourceMenuId: 10,
      targetMenuId: 20,
      position: 2,
    });

    expect(f.assign).not.toHaveBeenCalled();

    expect(f.load.mock.calls).toEqual([
      [10], [20], [10], [20],
    ]);
  });

  it("assigns without removing the source assignment", async () => {
    const f = setup("assign");

    const result =
      await executeBackendContentTransferV2(f.params);

    expect(result.source).toEqual(inventory([1, 42, 3]));
    expect(result.target).toEqual(inventory([4, 42, 5]));

    expect(f.assign).toHaveBeenCalledWith(20, 42, 2);
    expect(f.assign).toHaveBeenCalledTimes(1);
    expect(f.move).not.toHaveBeenCalled();
  });

  it("moves into an empty target menu", async () => {
    const f = setup();

    f.backend.set(20, []);

    f.move.mockImplementationOnce(async () => {
      f.backend.set(10, inventory([1, 3]));
      f.backend.set(20, inventory([42]));
    });

    const result =
      await executeBackendContentTransferV2({
        ...f.params,
        originalTarget: [],
        position: 1,
      });

    expect(result.target).toEqual(inventory([42]));
  });

  it.each([
    { sourceMenuId: 0 },
    { targetMenuId: -1 },
    { targetMenuId: 10 },
    { elementId: 0 },
    { position: 0 },
    { position: 1.5 },
    { position: 4 },
  ])("rejects invalid transfer requests", async overrides => {
    const f = setup();

    await expect(
      executeBackendContentTransferV2({
        ...f.params,
        ...overrides,
      }),
    ).rejects.toMatchObject({
      attemptedWrite: false,
    });

    expect(f.move).not.toHaveBeenCalled();
    expect(f.assign).not.toHaveBeenCalled();
  });

  it.each(["move", "assign"] as const)(
    "blocks duplicate target assignments for %s",
    async mode => {
      const f = setup(mode);

      const target = inventory([4, 42, 5]);

      f.backend.set(20, target);

      await expect(
        executeBackendContentTransferV2({
          ...f.params,
          originalTarget: target,
        }),
      ).rejects.toMatchObject({
        attemptedWrite: false,
      });

      expect(f.move).not.toHaveBeenCalled();
      expect(f.assign).not.toHaveBeenCalled();
    },
  );

  it("rejects a missing source assignment", async () => {
    const f = setup();

    const source = inventory([1, 3]);

    f.backend.set(10, source);

    await expect(
      executeBackendContentTransferV2({
        ...f.params,
        originalSource: source,
      }),
    ).rejects.toMatchObject({
      attemptedWrite: false,
    });

    expect(f.move).not.toHaveBeenCalled();
  });

  it.each([10, 20])(
    "rejects concurrent changes in menu %s",
    async menuId => {
      const f = setup();

      f.backend.set(menuId, inventory([99]));

      await expect(
        executeBackendContentTransferV2(f.params),
      ).rejects.toMatchObject({
        attemptedWrite: false,
      });

      expect(f.move).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      name: "zero-based position",
      entries: [
        { backendContentId: 1, position: 0 },
      ],
    },
    {
      name: "position gap",
      entries: [
        { backendContentId: 1, position: 2 },
      ],
    },
    {
      name: "duplicate positions",
      entries: [
        { backendContentId: 1, position: 1 },
        { backendContentId: 2, position: 1 },
      ],
    },
    {
      name: "duplicate content IDs",
      entries: [
        { backendContentId: 1, position: 1 },
        { backendContentId: 1, position: 2 },
      ],
    },
  ])("blocks malformed inventory: $name", async ({ entries }) => {
    const f = setup();

    f.backend.set(20, entries);

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: false,
      message: expect.stringMatching(
        /Invalid or duplicate content inventory|Invalid content positions/,
      ),
    });

    expect(f.move).not.toHaveBeenCalled();
    expect(f.assign).not.toHaveBeenCalled();
  });

  it("rejects an inactive session before loading", async () => {
    const f = setup();

    f.isCurrent.mockReturnValue(false);

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: false,
    });

    expect(f.load).not.toHaveBeenCalled();
    expect(f.move).not.toHaveBeenCalled();
  });

  it("blocks session changes during preflight", async () => {
    const f = setup();

    f.load.mockImplementationOnce(async () => {
      f.isCurrent.mockReturnValue(false);
      return inventory([1, 42, 3]);
    });

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: false,
    });

    expect(f.load).toHaveBeenCalledTimes(1);
    expect(f.move).not.toHaveBeenCalled();
  });

  it("reports uncertainty after a write and session change", async () => {
    const f = setup();

    f.move.mockImplementationOnce(async () => {
      f.isCurrent.mockReturnValue(false);
    });

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: true,
    });

    expect(f.move).toHaveBeenCalledTimes(1);
    expect(f.load).toHaveBeenCalledTimes(2);
  });

  it("rejects a backend no-op despite successful response", async () => {
    const f = setup();

    f.move.mockResolvedValueOnce(undefined);

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: true,
    });

    expect(f.move).toHaveBeenCalledTimes(1);
  });

  it("rejects an incorrect destination position", async () => {
    const f = setup();

    f.move.mockImplementationOnce(async () => {
      f.backend.set(10, inventory([1, 3]));
      f.backend.set(20, inventory([42, 4, 5]));
    });

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: true,
    });
  });

  it("rejects Assign if the source assignment disappears", async () => {
    const f = setup("assign");

    f.assign.mockImplementationOnce(async () => {
      f.backend.set(10, inventory([1, 3]));
      f.backend.set(20, inventory([4, 42, 5]));
    });

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: true,
    });
  });

  it("rejects unexpected loss of unrelated source content", async () => {
    const f = setup();

    f.move.mockImplementationOnce(async () => {
      f.backend.set(10, inventory([1]));
      f.backend.set(20, inventory([4, 42, 5]));
    });

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: true,
    });
  });

  it.each(["move", "assign"] as const)(
    "never retries a failed %s write",
    async mode => {
      const f = setup(mode);
      const operation = mode === "move" ? f.move : f.assign;

      operation.mockRejectedValueOnce(
        new Error("Network failure"),
      );

      await expect(
        executeBackendContentTransferV2(f.params),
      ).rejects.toMatchObject({
        attemptedWrite: true,
      });

      expect(operation).toHaveBeenCalledTimes(1);
      expect(f.load).toHaveBeenCalledTimes(2);
    },
  );

  it("reports failed post-write verification reads", async () => {
    const f = setup();

    f.load
      .mockResolvedValueOnce(inventory([1, 42, 3]))
      .mockResolvedValueOnce(inventory([4, 5]))
      .mockRejectedValueOnce(new Error("Reload failed"));

    await expect(
      executeBackendContentTransferV2(f.params),
    ).rejects.toMatchObject({
      attemptedWrite: true,
    });

    expect(f.move).toHaveBeenCalledTimes(1);
  });

  it("does not mutate original inventories", async () => {
    const f = setup();

    const before = JSON.stringify([
      f.params.originalSource,
      f.params.originalTarget,
    ]);

    await executeBackendContentTransferV2(f.params);

    expect(JSON.stringify([
      f.params.originalSource,
      f.params.originalTarget,
    ])).toBe(before);
  });

  it("exposes a distinct operation error type", () => {
    const error = new BackendContentTransferError(
      "Test",
      true,
    );

    expect(error.name).toBe("BackendContentTransferError");
    expect(error.attemptedWrite).toBe(true);
  });
});
