import {
  updateBackendContentElement,
  type BackendContentWriteContext,
} from "../src/template/editor/adapters/updateBackendContentElement";
import type {
  UpdateContentElementRequest,
} from "../src/api/implementation/Dynamic-Content-Api-V2";

const request: UpdateContentElementRequest = {
  content: {
    abstractSiteContentType: "SiteContentText",
    uniqueContentId: 42,
    editable: true,
    updatePeriodInSeconds: 0,
  },
};

function setup() {
  const updateContentElement = jest.fn().mockResolvedValue(undefined);

  const context: BackendContentWriteContext = {
    client: { updateContentElement },
    server: "https://test.example",
    authGeneration: 1,
    isLoggedIn: true,
    canEdit: true,
    isSwitchingServer: false,
    isLoggingOut: false,
  };

  return { updateContentElement, context };
}

describe("updateBackendContentElement", () => {
  it("sends an authorized update to the V2 client", async () => {
    const { updateContentElement, context } = setup();

    await updateBackendContentElement({
      elementId: 42,
      request,
      getContext: () => context,
    });

    expect(updateContentElement).toHaveBeenCalledTimes(1);
    expect(updateContentElement).toHaveBeenCalledWith(42, request);
  });

  it("blocks users without editing permission", async () => {
    const { updateContentElement, context } = setup();
    context.canEdit = false;

    await expect(
      updateBackendContentElement({
        elementId: 42,
        request,
        getContext: () => context,
      }),
    ).rejects.toThrow("not authorized");

    expect(updateContentElement).not.toHaveBeenCalled();
  });

  it("blocks writes during server switching", async () => {
    const { updateContentElement, context } = setup();
    context.isSwitchingServer = true;

    await expect(
      updateBackendContentElement({
        elementId: 42,
        request,
        getContext: () => context,
      }),
    ).rejects.toThrow("not authorized");

    expect(updateContentElement).not.toHaveBeenCalled();
  });

  it("rejects a response after logout", async () => {
    const { context } = setup();
    let resolveRequest!: () => void;

    const pending = new Promise<void>((resolve) => {
      resolveRequest = resolve;
    });

    context.client.updateContentElement = jest.fn(() => pending);

    const saving = updateBackendContentElement({
      elementId: 42,
      request,
      getContext: () => context,
    });

    context.isLoggedIn = false;
    context.authGeneration += 1;
    resolveRequest();

    await expect(saving).rejects.toThrow("stale session");
  });

  it("rejects invalid element IDs before sending", async () => {
    const { updateContentElement, context } = setup();

    await expect(
      updateBackendContentElement({
        elementId: -1,
        request,
        getContext: () => context,
      }),
    ).rejects.toThrow("Invalid content element ID");

    expect(updateContentElement).not.toHaveBeenCalled();
  });
});

describe("Coordinated PUT boundary", () => {
  it("rejects an invalid operation before writing", async () => {
    const { updateContentElement, context } = setup();
    const onWriteStarted = jest.fn();

    await expect(
      updateBackendContentElement({
        elementId: 42,
        request,
        getContext: () => context,
        isCurrent: () => false,
        onWriteStarted,
      }),
    ).rejects.toThrow();

    expect(onWriteStarted).not.toHaveBeenCalled();
    expect(updateContentElement).not.toHaveBeenCalled();
  });

  it("signals the write before invoking the PUT", async () => {
    const { updateContentElement, context } = setup();
    const events: string[] = [];

    updateContentElement.mockImplementationOnce(async () => {
      events.push("put");
    });

    await updateBackendContentElement({
      elementId: 42,
      request,
      getContext: () => context,
      isCurrent: () => true,
      onWriteStarted: () => events.push("started"),
    });

    expect(events).toEqual(["started", "put"]);
  });

  it("does not write when validation fails", async () => {
    const { updateContentElement, context } = setup();
    const onWriteStarted = jest.fn();

    await expect(
      updateBackendContentElement({
        elementId: -1,
        request,
        getContext: () => context,
        onWriteStarted,
      }),
    ).rejects.toThrow();

    expect(onWriteStarted).not.toHaveBeenCalled();
    expect(updateContentElement).not.toHaveBeenCalled();
  });

  it("rejects a response after operation invalidation", async () => {
    const { updateContentElement, context } = setup();

    let current = true;
    const onWriteStarted = jest.fn();

    updateContentElement.mockImplementationOnce(async () => {
      current = false;
    });

    await expect(
      updateBackendContentElement({
        elementId: 42,
        request,
        getContext: () => context,
        isCurrent: () => current,
        onWriteStarted,
      }),
    ).rejects.toThrow();

    expect(onWriteStarted).toHaveBeenCalledTimes(1);
    expect(updateContentElement).toHaveBeenCalledTimes(1);
  });

  it("detects an in-place authentication generation change", async () => {
    const { updateContentElement, context } = setup();

    updateContentElement.mockImplementationOnce(async () => {
      context.authGeneration += 1;
    });

    await expect(
      updateBackendContentElement({
        elementId: 42,
        request,
        getContext: () => context,
      }),
    ).rejects.toThrow("stale session");

    expect(updateContentElement).toHaveBeenCalledTimes(1);
  });

  it("does not retry a rejected PUT", async () => {
    const { updateContentElement, context } = setup();
    const onWriteStarted = jest.fn();

    updateContentElement.mockRejectedValueOnce(
      new Error("Network failure"),
    );

    await expect(
      updateBackendContentElement({
        elementId: 42,
        request,
        getContext: () => context,
        onWriteStarted,
      }),
    ).rejects.toThrow("Network failure");

    expect(onWriteStarted).toHaveBeenCalledTimes(1);
    expect(updateContentElement).toHaveBeenCalledTimes(1);
  });
});
