import {
  BackendContentOperationCoordinatorV2,
  type BackendContentOperationKind,
} from "../src/template/editor/adapters/backendContentOperationCoordinatorV2";

function setup() {
  const coordinator =
    new BackendContentOperationCoordinatorV2();

  const request = {
    scope: "server-a|generation-1",
    kind: "move" as const,
    menuIds: [10, 20],
  };

  return { coordinator, request };
}

describe("BackendContentOperationCoordinatorV2", () => {
  it("starts in an idle state", () => {
    const { coordinator } = setup();

    expect(coordinator.getStatus()).toBeNull();
    expect(coordinator.isBlocked()).toBe(false);
  });

  it("acquires an exclusive operation token", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin(request);

    expect(token).not.toBeNull();

    expect(
      coordinator.isOwner(token!, request.scope),
    ).toBe(true);

    expect(coordinator.isBlocked()).toBe(true);

    expect(coordinator.getStatus()).toEqual({
      ...request,
      phase: "running",
    });
  });

  it.each([
    "update",
    "create",
    "reorder",
    "remove",
    "move",
    "assign",
  ] as const)(
    "blocks concurrent %s operations",
    kind => {
      const { coordinator, request } = setup();

      coordinator.begin(request);

      expect(
        coordinator.begin({
          scope: request.scope,
          kind,
          menuIds:
            kind === "move" || kind === "assign"
              ? [30, 40]
              : [30],
        }),
      ).toBeNull();
    },
  );

  it("blocks overlapping operations in another session", () => {
    const { coordinator, request } = setup();

    coordinator.begin(request);

    expect(
      coordinator.begin({
        ...request,
        scope: "server-b|generation-2",
      }),
    ).toBeNull();
  });

  it("does not authorize an owner in another session", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin(request)!;

    expect(
      coordinator.isOwner(token, "other-session"),
    ).toBe(false);
  });

  it("rejects a forged token", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin(request)!;
    const forged = { id: token.id };

    expect(
      coordinator.isOwner(forged, request.scope),
    ).toBe(false);

    expect(
      coordinator.finish(forged, "verified"),
    ).toBe(false);

    expect(coordinator.isBlocked()).toBe(true);
  });

  it.each(["aborted", "verified"] as const)(
    "releases the lock after %s",
    outcome => {
      const { coordinator, request } = setup();

      const token = coordinator.begin(request)!;

      expect(
        coordinator.finish(token, outcome),
      ).toBe(true);

      expect(coordinator.getStatus()).toBeNull();
      expect(coordinator.isBlocked()).toBe(false);

      expect(
        coordinator.begin(request),
      ).not.toBeNull();
    },
  );

  it("does not let an old token release a newer operation", () => {
    const { coordinator, request } = setup();

    const old = coordinator.begin(request)!;

    coordinator.finish(old, "verified");

    const next = coordinator.begin(request)!;

    expect(
      coordinator.finish(old, "aborted"),
    ).toBe(false);

    expect(
      coordinator.isOwner(next, request.scope),
    ).toBe(true);
  });

  it("retains the lock after an uncertain write", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin(request)!;

    expect(
      coordinator.finish(token, "uncertain"),
    ).toBe(true);

    expect(coordinator.getStatus()).toEqual({
      ...request,
      phase: "uncertain",
    });

    expect(coordinator.isBlocked()).toBe(true);

    expect(
      coordinator.isOwner(token, request.scope),
    ).toBe(false);

    expect(coordinator.begin(request)).toBeNull();
  });

  it("does not clear uncertainty through repeated finish calls", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin(request)!;

    coordinator.finish(token, "uncertain");

    expect(
      coordinator.finish(token, "verified"),
    ).toBe(false);

    expect(
      coordinator.finish(token, "aborted"),
    ).toBe(false);

    expect(coordinator.getStatus()?.phase)
      .toBe("uncertain");
  });

  it("retains uncertainty across session changes", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin(request)!;

    coordinator.finish(token, "uncertain");

    expect(
      coordinator.begin({
        ...request,
        scope: "server-b|generation-2",
      }),
    ).toBeNull();
  });

  it("copies request and returned status inventories", () => {
    const { coordinator, request } = setup();

    coordinator.begin(request);

    request.menuIds.push(999);

    const status = coordinator.getStatus()!;

    (status.menuIds as number[]).push(888);

    expect(coordinator.getStatus()?.menuIds)
      .toEqual([10, 20]);
  });

  it.each([
    { menuIds: [] },
    { menuIds: [0, 20] },
    { menuIds: [-1, 20] },
    { menuIds: [10, 10] },
    { menuIds: [10, 1.5] },
    { menuIds: [10, NaN] },
    { menuIds: [10] },
    { menuIds: [10, 20, 30] },
    { scope: "" },
    { scope: "   " },
    { kind: "unknown" as BackendContentOperationKind },
    { kind: "update" as const },
  ])("rejects invalid requests: %j", overrides => {
    const { coordinator, request } = setup();

    expect(
      coordinator.begin({
        ...request,
        ...overrides,
      }),
    ).toBeNull();

    expect(coordinator.isBlocked()).toBe(false);
  });

  it("supports single-menu content updates", () => {
    const { coordinator, request } = setup();

    const token = coordinator.begin({
      scope: request.scope,
      kind: "update",
      menuIds: [10],
    });

    expect(token).not.toBeNull();

    expect(
      coordinator.finish(token!, "verified"),
    ).toBe(true);
  });
});

describe("Central write tracking", () => {
  it.each([
    "update",
    "create",
    "reorder",
    "remove",
    "move",
    "assign",
  ] as const)(
    "retains uncertainty after an aborted %s write",
    kind => {
      const { coordinator, request } = setup();

      const token = coordinator.begin({
        ...request,
        kind,
        menuIds:
          kind === "move" || kind === "assign"
            ? [10, 20]
            : [10],
      })!;

      expect(token).not.toBeNull();

      expect(
        coordinator.markWriteStarted(token, request.scope),
      ).toBe(true);

      expect(
        coordinator.finish(token, "aborted"),
      ).toBe(true);

      expect(coordinator.getStatus()?.phase)
        .toBe("uncertain");

      expect(coordinator.isBlocked()).toBe(true);
      expect(coordinator.begin(request)).toBeNull();
    },
  );

  it("releases a genuine preflight abort", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    expect(
      coordinator.finish(token, "aborted"),
    ).toBe(true);

    expect(coordinator.isBlocked()).toBe(false);
  });

  it("releases a verified write", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    expect(
      coordinator.markWriteStarted(token, request.scope),
    ).toBe(true);

    expect(
      coordinator.finish(token, "verified"),
    ).toBe(true);

    expect(coordinator.getStatus()).toBeNull();
  });

  it("allows sequential writes under the same token", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    for (let i = 0; i < 3; i += 1) {
      expect(
        coordinator.markWriteStarted(token, request.scope),
      ).toBe(true);
    }

    expect(
      coordinator.isOwner(token, request.scope),
    ).toBe(true);

    coordinator.finish(token, "aborted");

    expect(coordinator.getStatus()?.phase)
      .toBe("uncertain");
  });

  it("rejects write tracking with a forged token", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    expect(
      coordinator.markWriteStarted(
        { id: token.id },
        request.scope,
      ),
    ).toBe(false);

    coordinator.finish(token, "aborted");

    expect(coordinator.isBlocked()).toBe(false);
  });

  it("rejects write tracking from another session", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    expect(
      coordinator.markWriteStarted(token, "other-session"),
    ).toBe(false);

    coordinator.finish(token, "aborted");

    expect(coordinator.isBlocked()).toBe(false);
  });

  it("rejects an old token after a new operation begins", () => {
    const { coordinator, request } = setup();
    const old = coordinator.begin(request)!;

    coordinator.finish(old, "aborted");

    const next = coordinator.begin(request)!;

    expect(
      coordinator.markWriteStarted(old, request.scope),
    ).toBe(false);

    expect(
      coordinator.isOwner(next, request.scope),
    ).toBe(true);

    coordinator.finish(next, "aborted");

    expect(coordinator.isBlocked()).toBe(false);
  });

  it("cannot mark an uncertain operation as running again", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    coordinator.markWriteStarted(token, request.scope);
    coordinator.finish(token, "uncertain");

    expect(
      coordinator.markWriteStarted(token, request.scope),
    ).toBe(false);

    expect(
      coordinator.finish(token, "verified"),
    ).toBe(false);

    expect(coordinator.getStatus()?.phase)
      .toBe("uncertain");
  });

  it("does not mutate the lock on invalid outcomes", () => {
    const { coordinator, request } = setup();
    const token = coordinator.begin(request)!;

    coordinator.markWriteStarted(token, request.scope);

    expect(
      coordinator.finish(token, "invalid" as any),
    ).toBe(false);

    expect(coordinator.getStatus()?.phase)
      .toBe("running");

    coordinator.finish(token, "aborted");

    expect(coordinator.getStatus()?.phase)
      .toBe("uncertain");
  });
});
