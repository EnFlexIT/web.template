import React from "react";

import {
  act,
  render,
} from "@testing-library/react-native";

import {
  useAppSelector,
} from "../src/template/state/store/useAppSelector";

import {
  BackendContentLivePreviewProvider,
  useBackendContentOperationV2,
} from "../src/template/editor/context/BackendContentLivePreviewContext";

import type {
  BackendContentOperationToken,
} from "../src/template/editor/adapters/backendContentOperationCoordinatorV2";

jest.mock(
  "../src/template/state/store/useAppSelector",
  () => ({
    useAppSelector: jest.fn(),
  }),
);

const mockSelector =
  useAppSelector as unknown as jest.Mock;

type Operations =
  ReturnType<typeof useBackendContentOperationV2>;

let first: Operations;
let second: Operations;

let api: {
  ip: string;
  authGeneration: number;
  isLoggedIn: boolean;
  isLoggingOut: boolean;
  isSwitchingServer: boolean;
};

function FirstConsumer() {
  first = useBackendContentOperationV2();
  return null;
}

function SecondConsumer() {
  second = useBackendContentOperationV2();
  return null;
}

function tree(showFirst = true) {
  return (
    <BackendContentLivePreviewProvider>
      {showFirst && <FirstConsumer />}
      <SecondConsumer />
    </BackendContentLivePreviewProvider>
  );
}

function beginMove(): BackendContentOperationToken {
  let token: BackendContentOperationToken | null = null;

  act(() => {
    token = first.beginOperation("move", [10, 20]);
  });

  expect(token).not.toBeNull();

  return token!;
}

beforeEach(() => {
  api = {
    ip: "https://test.invalid",
    authGeneration: 1,
    isLoggedIn: true,
    isLoggingOut: false,
    isSwitchingServer: false,
  };

  mockSelector.mockImplementation(
    selector => selector({ api }),
  );
});

describe("Backend content operation context V2", () => {
  it("fails closed without a provider", () => {
    render(<FirstConsumer />);

    expect(first.available).toBe(false);
    expect(first.isOperationBlocked()).toBe(true);

    expect(
      first.beginOperation("update", [10]),
    ).toBeNull();
  });

  it("starts with an available idle coordinator", () => {
    render(tree());

    expect(first.available).toBe(true);
    expect(first.phase).toBe("idle");
    expect(second.phase).toBe("idle");

    expect(first.isOperationBlocked()).toBe(false);
  });

  it("shares one exclusive lock between siblings", () => {
    render(tree());

    const token = beginMove();

    expect(first.phase).toBe("running");
    expect(second.phase).toBe("running");

    expect(second.isOperationBlocked()).toBe(true);

    expect(
      second.beginOperation("assign", [30, 40]),
    ).toBeNull();

    expect(
      first.isOperationOwner(token),
    ).toBe(true);
  });

  it("updates all consumers when the operation finishes", () => {
    render(tree());

    const token = beginMove();

    act(() => {
      expect(
        first.finishOperation(token, "verified"),
      ).toBe(true);
    });

    expect(first.phase).toBe("idle");
    expect(second.phase).toBe("idle");

    expect(second.isOperationBlocked()).toBe(false);
  });

  it("retains uncertainty after a consumer unmounts", () => {
    const view = render(tree());

    const token = beginMove();

    act(() => {
      first.finishOperation(token, "uncertain");
    });

    view.rerender(tree(false));

    expect(second.phase).toBe("uncertain");
    expect(second.isOperationBlocked()).toBe(true);

    expect(
      second.beginOperation("remove", [20]),
    ).toBeNull();

    view.rerender(tree());

    expect(first.phase).toBe("uncertain");
  });

  it("does not release pending operations on consumer unmount", () => {
    const view = render(tree());

    const token = beginMove();
    const finalize = first.finishOperation;

    view.rerender(tree(false));

    expect(second.phase).toBe("running");

    expect(
      second.beginOperation("create", [20]),
    ).toBeNull();

    act(() => {
      finalize(token, "verified");
    });

    expect(second.phase).toBe("idle");
  });

  it("rejects forged operation tokens", () => {
    render(tree());

    const token = beginMove();

    expect(
      second.finishOperation(
        { id: token.id },
        "verified",
      ),
    ).toBe(false);

    expect(first.phase).toBe("running");
  });

  it.each([
    { isLoggedIn: false },
    { isLoggingOut: true },
    { isSwitchingServer: true },
    { ip: "" },
    { ip: "   " },
  ])("blocks inactive API scopes: %j", overrides => {
    api = { ...api, ...overrides };

    render(tree());

    expect(first.available).toBe(false);

    expect(
      first.beginOperation("update", [10]),
    ).toBeNull();

    expect(first.isOperationBlocked()).toBe(true);
  });

  it("rejects callbacks from an old session", () => {
    const view = render(tree());

    const oldBegin = first.beginOperation;

    api = {
      ...api,
      authGeneration: 2,
    };

    view.rerender(tree());

    expect(
      oldBegin("update", [10]),
    ).toBeNull();

    expect(first.phase).toBe("idle");
  });

  it("preserves pending operations during session changes", () => {
    const view = render(tree());

    const token = beginMove();
    const finalize = first.finishOperation;

    api = {
      ...api,
      authGeneration: 2,
    };

    view.rerender(tree());

    expect(
      first.isOperationOwner(token),
    ).toBe(false);

    expect(
      first.beginOperation("update", [10]),
    ).toBeNull();

    act(() => {
      finalize(token, "uncertain");
    });

    expect(first.phase).toBe("uncertain");
    expect(second.phase).toBe("uncertain");
  });

  it("allows an old operation to abort safely after logout", () => {
    const view = render(tree());

    const token = beginMove();
    const finalize = first.finishOperation;

    api = {
      ...api,
      isLoggedIn: false,
    };

    view.rerender(tree());

    expect(
      first.isOperationOwner(token),
    ).toBe(false);

    act(() => {
      finalize(token, "aborted");
    });

    expect(first.phase).toBe("idle");

    // A logged-out session remains blocked even when idle.
    expect(first.isOperationBlocked()).toBe(true);
  });

  it("rejects invalid operation requests without locking", () => {
    render(tree());

    expect(
      first.beginOperation("move", [10, 10]),
    ).toBeNull();

    expect(first.phase).toBe("idle");
    expect(second.isOperationBlocked()).toBe(false);
  });
});

describe("Central provider write tracking", () => {
  it("fails closed outside the provider", () => {
    render(<FirstConsumer />);

    expect(
      first.markWriteStarted({
        id: Symbol("invalid"),
      }),
    ).toBe(false);
  });

  it("propagates uncertainty to all consumers after abort", () => {
    render(tree());
    const token = beginMove();

    act(() => {
      expect(first.markWriteStarted(token)).toBe(true);
      expect(first.finishOperation(token, "aborted"))
        .toBe(true);
    });

    expect(first.phase).toBe("uncertain");
    expect(second.phase).toBe("uncertain");
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("releases the lock after verified writing", () => {
    render(tree());
    const token = beginMove();

    act(() => {
      expect(first.markWriteStarted(token)).toBe(true);
      expect(first.finishOperation(token, "verified"))
        .toBe(true);
    });

    expect(second.phase).toBe("idle");
    expect(second.isOperationBlocked()).toBe(false);
  });

  it("rejects write tracking after a session change", () => {
    const view = render(tree());
    const token = beginMove();

    const oldMark = first.markWriteStarted;
    const finalize = first.finishOperation;

    api = {
      ...api,
      authGeneration: 2,
    };

    view.rerender(tree());

    expect(oldMark(token)).toBe(false);
    expect(first.markWriteStarted(token)).toBe(false);

    act(() => {
      finalize(token, "aborted");
    });

    expect(second.phase).toBe("idle");
  });

  it("retains a started write after a session change", () => {
    const view = render(tree());
    const token = beginMove();

    expect(first.markWriteStarted(token)).toBe(true);

    const finalize = first.finishOperation;

    api = {
      ...api,
      authGeneration: 2,
    };

    view.rerender(tree());

    act(() => {
      finalize(token, "aborted");
    });

    expect(second.phase).toBe("uncertain");
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("preserves write tracking after consumer unmount", () => {
    const view = render(tree());
    const token = beginMove();

    expect(first.markWriteStarted(token)).toBe(true);

    const finalize = first.finishOperation;

    view.rerender(tree(false));

    expect(second.phase).toBe("running");

    act(() => {
      finalize(token, "aborted");
    });

    expect(second.phase).toBe("uncertain");
  });

  it("does not accept a forged write token", () => {
    render(tree());
    const token = beginMove();

    expect(
      second.markWriteStarted({ id: token.id }),
    ).toBe(false);

    act(() => {
      first.finishOperation(token, "aborted");
    });

    expect(second.phase).toBe("idle");
  });
});

describe("Read-only recovery context integration V2", () => {
  function makeUncertain() {
    const token = beginMove();

    act(() => {
      expect(first.markWriteStarted(token)).toBe(true);
      expect(first.finishOperation(token, "uncertain"))
        .toBe(true);
    });

    return token;
  }

  function access() {
    return {
      isAuthorized: jest.fn(() => true),
      load: jest.fn(async (_menuId: number) => [
        {
          backendContentId: 41,
          position: 1,
        },
      ]),
    };
  }

  it("fails closed outside the provider", async () => {
    render(<FirstConsumer />);

    const reader = access();

    expect(first.canInspectRecovery()).toBe(false);

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("provider unavailable");

    expect(reader.load).not.toHaveBeenCalled();
  });

  it("does not inspect an idle coordinator", async () => {
    render(tree());

    const reader = access();

    expect(first.canInspectRecovery()).toBe(false);

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("not eligible");

    expect(reader.load).not.toHaveBeenCalled();
  });

  it("does not inspect a running operation", async () => {
    render(tree());

    beginMove();

    const reader = access();

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("not eligible");

    expect(reader.load).not.toHaveBeenCalled();
  });

  it("inspects both affected menus without unlocking", async () => {
    render(tree());

    const token = makeUncertain();
    const reader = access();

    expect(first.canInspectRecovery()).toBe(true);

    const result = await first.inspectRecovery(reader);

    expect(result.kind).toBe("move");

    expect(result.menus.map(menu => menu.menuId))
      .toEqual([10, 20]);

    expect(reader.load.mock.calls)
      .toEqual([[10], [20]]);

    expect(second.phase).toBe("uncertain");
    expect(second.isOperationBlocked()).toBe(true);

    expect(second.finishOperation(token, "verified"))
      .toBe(false);

    expect(second.beginOperation("update", [10]))
      .toBeNull();
  });

  it("rejects recovery without additional authorization", async () => {
    render(tree());
    makeUncertain();

    const reader = access();

    reader.isAuthorized.mockReturnValue(false);

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("stale");

    expect(reader.load).not.toHaveBeenCalled();

    expect(second.isOperationBlocked()).toBe(true);
  });

  it("blocks concurrent recovery requests", async () => {
    render(tree());
    makeUncertain();

    const reader = access();

    let resolveRead!: (entries: {
      backendContentId: number;
      position: number;
    }[]) => void;

    reader.load.mockImplementationOnce(
      () => new Promise(resolve => {
        resolveRead = resolve;
      }),
    );

    const pending = first.inspectRecovery(reader);

    expect(second.isRecoveryRunning()).toBe(true);
    expect(second.canInspectRecovery()).toBe(false);

    const secondReader = access();

    await expect(second.inspectRecovery(secondReader))
      .rejects.toThrow("not eligible");

    expect(secondReader.load).not.toHaveBeenCalled();

    resolveRead([]);

    await pending;

    expect(second.isRecoveryRunning()).toBe(false);
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("rejects recovery after an auth generation change", async () => {
    const view = render(tree());

    makeUncertain();

    const oldInspect = first.inspectRecovery;

    api = {
      ...api,
      authGeneration: 2,
    };

    view.rerender(tree());

    const reader = access();

    expect(first.canInspectRecovery()).toBe(false);

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("not eligible");

    await expect(oldInspect(reader))
      .rejects.toThrow("not eligible");

    expect(reader.load).not.toHaveBeenCalled();
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("rejects recovery from a different server", async () => {
    const view = render(tree());

    makeUncertain();

    api = {
      ...api,
      ip: "https://other.invalid",
    };

    view.rerender(tree());

    const reader = access();

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("not eligible");

    expect(reader.load).not.toHaveBeenCalled();
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("stops when authorization is lost during a read", async () => {
    render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockImplementationOnce(async () => {
      reader.isAuthorized.mockReturnValue(false);

      return [];
    });

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("stale");

    expect(reader.load).toHaveBeenCalledTimes(1);

    expect(second.isRecoveryRunning()).toBe(false);
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("rejects results after a session change during a read", async () => {
    const view = render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockImplementationOnce(async () => {
      api = {
        ...api,
        authGeneration: 2,
      };

      view.rerender(tree());

      return [];
    });

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("stale");

    expect(reader.load).toHaveBeenCalledTimes(1);
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("rejects a session that changes away and back", async () => {
    const view = render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockImplementationOnce(async () => {
      const previous = api;

      api = {
        ...api,
        ip: "https://temporary.invalid",
      };

      view.rerender(tree());

      api = previous;

      view.rerender(tree());

      return [];
    });

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("stale");

    expect(reader.load).toHaveBeenCalledTimes(1);
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("rejects a result after the provider unmounts", async () => {
    const view = render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockImplementationOnce(async () => {
      view.unmount();

      return [];
    });

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("stale");

    expect(reader.load).toHaveBeenCalledTimes(1);
  });

  it("does not unlock after a failed inspection", async () => {
    render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockRejectedValueOnce(
      new Error("Network unavailable"),
    );

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("Network unavailable");

    expect(second.isRecoveryRunning()).toBe(false);
    expect(second.isOperationBlocked()).toBe(true);

    expect(second.canInspectRecovery()).toBe(true);
  });

  it("rejects invalid inventories without unlocking", async () => {
    render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockResolvedValueOnce([
      {
        backendContentId: 41,
        position: 1,
      },
      {
        backendContentId: 41,
        position: 2,
      },
    ]);

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow(/recovery inventory/i);

    expect(reader.load).toHaveBeenCalledTimes(1);
    expect(second.isOperationBlocked()).toBe(true);
  });

  it("allows another read-only inspection after failure", async () => {
    render(tree());

    makeUncertain();

    const reader = access();

    reader.load.mockRejectedValueOnce(
      new Error("Temporary error"),
    );

    await expect(first.inspectRecovery(reader))
      .rejects.toThrow("Temporary error");

    const result = await second.inspectRecovery(reader);

    expect(result.menus).toHaveLength(2);
    expect(second.isOperationBlocked()).toBe(true);
  });
});
