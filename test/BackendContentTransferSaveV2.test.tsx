import React from "react";
import i18next from "i18next";

import {
  I18nextProvider,
  initReactI18next,
} from "react-i18next";

import {
  act,
  fireEvent,
  render,
  screen,
} from "@testing-library/react-native";

import {
  useAppSelector,
} from "../src/template/state/store/useAppSelector";

import {
  selectCanEditInUiPreview,
} from "../src/template/state/authorization/selectUiPreviewMode";

import {
  selectBackendContentWriteContext,
} from "../src/template/editor/adapters/updateBackendContentElementFromStore";

import {
  loadBackendMenusForEditorV2,
} from "../src/template/editor/adapters/loadBackendMenusForEditorV2";

import {
  loadBackendMenuContentFromStore,
} from "../src/template/editor/adapters/loadBackendMenuContentFromStore";

import {
  BackendContentTransferV2,
} from "../src/template/editor/components/BackendContentTransferV2";

import {
  BackendContentLivePreviewProvider,
  useBackendContentOperationV2,
} from "../src/template/editor/context/BackendContentLivePreviewContext";

let sharedOperations:
  ReturnType<typeof useBackendContentOperationV2>;

function OperationObserver() {
  sharedOperations = useBackendContentOperationV2();
  return null;
}

const de = require("../assets/locales/de/Editor.json");
const en = require("../assets/locales/en/Editor.json");

jest.mock(
  "../src/template/state/store/useAppSelector",
  () => ({ useAppSelector: jest.fn() }),
);

jest.mock(
  "../src/template/state/authorization/selectUiPreviewMode",
  () => ({ selectCanEditInUiPreview: jest.fn() }),
);

jest.mock(
  "../src/template/editor/adapters/updateBackendContentElementFromStore",
  () => ({ selectBackendContentWriteContext: jest.fn() }),
);

jest.mock(
  "../src/template/editor/adapters/loadBackendMenusForEditorV2",
  () => ({ loadBackendMenusForEditorV2: jest.fn() }),
);

jest.mock(
  "../src/template/editor/adapters/loadBackendMenuContentFromStore",
  () => ({ loadBackendMenuContentFromStore: jest.fn() }),
);

jest.mock(
  "../src/template/components/design-system/themed/ThemedText",
  () => ({
    ThemedText: require("react-native").Text,
  }),
);

jest.mock(
  "../src/template/components/design-system/ui-elements/ActionButton",
  () => {
    const React = require("react");
    const { Pressable, Text } = require("react-native");

    return {
      ActionButton: (props: {
        label: string;
        disabled?: boolean;
        onPress: () => void;
      }) =>
        React.createElement(
          Pressable,
          {
            accessibilityRole: "button",
            accessibilityState: {
              disabled: Boolean(props.disabled),
            },
            disabled: props.disabled,
            onPress: props.onPress,
          },
          React.createElement(
            Text,
            null,
            props.label,
          ),
        ),
    };
  },
);

const loadMenus = loadBackendMenusForEditorV2 as jest.Mock;
const loadContent = loadBackendMenuContentFromStore as jest.Mock;

const move = jest.fn();
const assign = jest.fn();
const remove = jest.fn();

const menus = [
  { menuId: 10, caption: "Source menu" },
  { menuId: 20, caption: "Target A" },
  { menuId: 30, caption: "Target B" },
];

function inventory(ids: number[]) {
  return ids.map((backendContentId, index) => ({
    backendContentId,
    position: index + 1,
  }));
}

function deferred() {
  let resolve!: (value: any) => void;

  const promise = new Promise<any>(done => {
    resolve = done;
  });

  return { promise, resolve };
}

let state: any;

const getState = () => state;

async function mount(
  originalSource = inventory([41, 42, 43]),
  onTransferred = jest.fn(),
) {
  const instance = i18next.createInstance();

  await instance.use(initReactI18next).init({
    lng: "de",
    fallbackLng: false,
    ns: ["Editor"],
    defaultNS: "Editor",
    resources: {
      de: { Editor: de },
      en: { Editor: en },
    },
    interpolation: { escapeValue: false },
  });

  let sourceMenuId = 10;
  let elementId = 42;
  let source = originalSource;

  const element = () => (
    <I18nextProvider i18n={instance}>
      <BackendContentLivePreviewProvider>
        <OperationObserver />
        <BackendContentTransferV2
        sourceMenuId={sourceMenuId}
        elementId={elementId}
        originalSource={source}
        getState={getState}
        onTransferred={onTransferred}
        />
      </BackendContentLivePreviewProvider>
    </I18nextProvider>
  );

  const view = render(element());

  return {
    instance,
    onTransferred,
    redraw: (
      nextMenuId = sourceMenuId,
      nextElementId = elementId,
      nextSource = source,
    ) => {
      sourceMenuId = nextMenuId;
      elementId = nextElementId;
      source = nextSource;

      view.rerender(element());
    },
  };
}

async function openPreview() {
  fireEvent.press(
    screen.getByText(de.contentTransfer.open),
  );

  await screen.findByText("Target A");
}

async function selectTarget(menuId = 20) {
  fireEvent.press(
    screen.getByTestId(
      `content-transfer-target-${menuId}`,
    ),
  );

  await screen.findByText(
    de.contentTransfer.targetAfter,
  );
}

beforeEach(() => {
  jest.clearAllMocks();

  loadMenus.mockReset().mockResolvedValue(menus);

  loadContent.mockReset().mockImplementation(
    async ({ menuId }) =>
      menuId === 20
        ? inventory([51, 52])
        : inventory([61]),
  );

  state = {
    language: { language: "de" },
    backendRoles: {
      status: "ready",
      roles: ["EDITOR"],
    },
    previewAllowed: true,
    api: {
      ip: "https://test.invalid",
      authGeneration: 1,
      isLoggedIn: true,
      isLoggingOut: false,
      isSwitchingServer: false,
      dynamic_content_api_v2: {
        defaultApi: {
          updateAssignmentAndPosition: move,
          assignContentToMenu: assign,
          removeAssignment: remove,
        },
      },
    },
  };

  (useAppSelector as unknown as jest.Mock)
    .mockImplementation(selector => selector(state));

  (selectCanEditInUiPreview as jest.Mock)
    .mockImplementation(s => s.previewAllowed);

  (selectBackendContentWriteContext as jest.Mock)
    .mockImplementation(s => ({
      client: s.api.dynamic_content_api_v2.defaultApi,
      server: s.api.ip,
      authGeneration: s.api.authGeneration,
      isLoggedIn: s.api.isLoggedIn,
      isLoggingOut: s.api.isLoggingOut,
      isSwitchingServer: s.api.isSwitchingServer,
      canEdit: s.backendRoles.roles.includes("EDITOR"),
    }));
});

jest.mock(
  "../src/template/editor/adapters/backendContentTransferPolicyV2",
  () => ({
    CONTENT_TRANSFER_WRITES_ENABLED: true,
  }),
);

jest.mock(
  "../src/template/editor/adapters/moveBackendContentElementV2",
  () => ({
    moveBackendContentElementFromStoreV2: jest.fn(),
  }),
);

jest.mock(
  "../src/template/editor/adapters/assignBackendContentToMenuV2",
  () => ({
    assignBackendContentToMenuFromStoreV2: jest.fn(),
  }),
);

import {
  moveBackendContentElementFromStoreV2,
} from "../src/template/editor/adapters/moveBackendContentElementV2";

import {
  assignBackendContentToMenuFromStoreV2,
} from "../src/template/editor/adapters/assignBackendContentToMenuV2";

const moveWrite =
  moveBackendContentElementFromStoreV2 as jest.Mock;

const assignWrite =
  assignBackendContentToMenuFromStoreV2 as jest.Mock;

let backend: Map<number, ReturnType<typeof inventory>>;

beforeEach(() => {
  backend = new Map([
    [10, inventory([41, 42, 43])],
    [20, inventory([51, 52])],
    [30, inventory([61])],
  ]);

  loadContent.mockReset().mockImplementation(
    async ({ menuId }) => {
      const entries = backend.get(menuId);

      if (!entries) {
        throw new Error("Menu not found");
      }

      return entries.map(entry => ({ ...entry }));
    },
  );

  moveWrite.mockReset().mockImplementation(
    async ({ request }) => {
      const source = backend.get(request.sourceMenuId)!;
      const target = backend.get(request.targetMenuId)!;

      const remaining = source
        .map(entry => entry.backendContentId)
        .filter(id => id !== request.elementId);

      const destination = target.map(
        entry => entry.backendContentId,
      );

      destination.splice(
        request.position - 1,
        0,
        request.elementId,
      );

      backend.set(
        request.sourceMenuId,
        inventory(remaining),
      );

      backend.set(
        request.targetMenuId,
        inventory(destination),
      );
    },
  );

  assignWrite.mockReset().mockImplementation(
    async ({ menuId, elementId, position }) => {
      const target = backend.get(menuId)!;

      const destination = target.map(
        entry => entry.backendContentId,
      );

      destination.splice(
        position - 1,
        0,
        elementId,
      );

      backend.set(menuId, inventory(destination));
    },
  );
});

function saveButton() {
  return screen.getByRole("button", {
    name: de.contentTransfer.confirm,
  });
}

async function prepare(
  mode: "move" | "assign" = "move",
) {
  const view = await mount();

  await openPreview();
  await selectTarget();

  if (mode === "assign") {
    fireEvent.press(
      screen.getByText(de.contentTransfer.assign),
    );
  }

  expect(
    saveButton().props.accessibilityState.disabled,
  ).toBe(false);

  return view;
}

describe("BackendContentTransferV2 controlled save", () => {
  it("moves content and refreshes both verified menus", async () => {
    const view = await prepare();

    await act(async () => {
      fireEvent.press(saveButton());
    });

    expect(moveWrite).toHaveBeenCalledTimes(1);

    expect(moveWrite).toHaveBeenCalledWith({
      request: {
        elementId: 42,
        sourceMenuId: 10,
        targetMenuId: 20,
        position: 3,
      },
      getState,
    });

    expect(assignWrite).not.toHaveBeenCalled();

    expect(backend.get(10)).toEqual(
      inventory([41, 43]),
    );

    expect(backend.get(20)).toEqual(
      inventory([51, 52, 42]),
    );

    expect(view.onTransferred)
      .toHaveBeenCalledTimes(1);

    expect(view.onTransferred)
      .toHaveBeenCalledWith(10, 20);

    expect(sharedOperations.phase).toBe("idle");
    expect(sharedOperations.isOperationBlocked()).toBe(false);

    expect(
      screen.queryByTestId(
        "backend-content-transfer-preview",
      ),
    ).toBeNull();
  });

  it("assigns content without removing the source", async () => {
    const view = await prepare("assign");

    await act(async () => {
      fireEvent.press(saveButton());
    });

    expect(moveWrite).not.toHaveBeenCalled();

    expect(assignWrite).toHaveBeenCalledTimes(1);

    expect(assignWrite).toHaveBeenCalledWith({
      menuId: 20,
      elementId: 42,
      position: 3,
      getState,
    });

    expect(backend.get(10)).toEqual(
      inventory([41, 42, 43]),
    );

    expect(backend.get(20)).toEqual(
      inventory([51, 52, 42]),
    );

    expect(view.onTransferred)
      .toHaveBeenCalledWith(10, 20);
  });

  it.each([10, 20])(
    "aborts when menu %s changed after preview",
    async menuId => {
      const view = await prepare();

      backend.set(menuId, inventory([999]));

      fireEvent.press(saveButton());

      await screen.findByText(
        de.contentTransfer.saveAborted,
      );

      expect(moveWrite).not.toHaveBeenCalled();
      expect(assignWrite).not.toHaveBeenCalled();
      expect(view.onTransferred).not.toHaveBeenCalled();
    },
  );

  it("aborts if the target menu disappears", async () => {
    const view = await prepare();

    loadMenus.mockResolvedValueOnce([
      menus[0],
      menus[2],
    ]);

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveAborted,
    );

    expect(moveWrite).not.toHaveBeenCalled();
    expect(assignWrite).not.toHaveBeenCalled();
    expect(view.onTransferred).not.toHaveBeenCalled();
  });

  it("prevents repeated save requests", async () => {
    const view = await prepare();
    const pending = deferred();

    loadMenus.mockReturnValueOnce(pending.promise);

    const button = saveButton();

    fireEvent.press(button);
    fireEvent.press(button);

    expect(loadMenus).toHaveBeenCalledTimes(2);

    await act(async () => {
      pending.resolve(menus);
      await pending.promise;
    });

    expect(moveWrite).toHaveBeenCalledTimes(1);

    expect(view.onTransferred)
      .toHaveBeenCalledTimes(1);
  });

  it.each(["move", "assign"] as const)(
    "reports uncertain %s writes without retry",
    async mode => {
      const view = await prepare(mode);

      const write =
        mode === "move" ? moveWrite : assignWrite;

      write.mockRejectedValueOnce(
        new Error("Network failure"),
      );

      fireEvent.press(saveButton());

      await screen.findByText(
        de.contentTransfer.saveUncertain,
      );

      expect(write).toHaveBeenCalledTimes(1);

      expect(view.onTransferred)
        .not.toHaveBeenCalled();

      expect(
        saveButton().props.accessibilityState.disabled,
      ).toBe(true);

      fireEvent.press(saveButton());

      expect(write).toHaveBeenCalledTimes(1);
      expect(screen.queryByText("Network failure")).toBeNull();
    },
  );

  it("rejects a successful response without a real change", async () => {
    const view = await prepare();

    moveWrite.mockResolvedValueOnce(undefined);

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveUncertain,
    );

    expect(moveWrite).toHaveBeenCalledTimes(1);

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("rejects Assign if the source disappears", async () => {
    const view = await prepare("assign");

    assignWrite.mockImplementationOnce(async () => {
      backend.set(10, inventory([41, 43]));
      backend.set(20, inventory([51, 52, 42]));
    });

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveUncertain,
    );

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("stops before writing when permission is revoked", async () => {
    const view = await prepare();
    const pending = deferred();

    loadMenus.mockReturnValueOnce(pending.promise);

    fireEvent.press(saveButton());

    state.backendRoles.roles = ["USER"];

    view.redraw();

    await act(async () => {
      pending.resolve(menus);
      await pending.promise;
    });

    expect(moveWrite).not.toHaveBeenCalled();
    expect(assignWrite).not.toHaveBeenCalled();

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("rejects a stale session before starting a save", async () => {
    const view = await prepare();

    // Change Redux state without rerendering the old button.
    state.api.authGeneration += 1;

    await act(async () => {
      fireEvent.press(saveButton());
    });

    expect(loadMenus).toHaveBeenCalledTimes(1);
    expect(moveWrite).not.toHaveBeenCalled();
    expect(assignWrite).not.toHaveBeenCalled();

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("does not report success after a session change during writing", async () => {
    const view = await prepare();
    const pending = deferred();

    moveWrite.mockReturnValueOnce(pending.promise);

    await act(async () => {
      fireEvent.press(saveButton());
    });

    expect(moveWrite).toHaveBeenCalledTimes(1);

    state.api.authGeneration += 1;
    view.redraw();

    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
    });

    expect(view.onTransferred)
      .not.toHaveBeenCalled();

    expect(moveWrite).toHaveBeenCalledTimes(1);

    expect(
      screen.queryByTestId(
        "backend-content-transfer-preview",
      ),
    ).toBeNull();
  });

  it("reports a failed verification read without repeating the write", async () => {
    const view = await prepare();

    loadContent
      .mockResolvedValueOnce(inventory([41, 42, 43]))
      .mockResolvedValueOnce(inventory([51, 52]))
      .mockRejectedValueOnce(new Error("Reload failed"));

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveUncertain,
    );

    expect(moveWrite).toHaveBeenCalledTimes(1);

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("localizes uncertain save errors in English", async () => {
    const view = await prepare();

    moveWrite.mockRejectedValueOnce(
      new Error("Network failure"),
    );

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveUncertain,
    );

    await act(async () => {
      await view.instance.changeLanguage("en");
    });

    expect(
      screen.getByText(en.contentTransfer.saveUncertain),
    ).toBeTruthy();

    expect(screen.queryByText("Network failure")).toBeNull();

    expect(moveWrite).toHaveBeenCalledTimes(1);
  });

  it("blocks saving while another shared operation is active", async () => {
    const view = await prepare();

    let token: ReturnType<
      typeof sharedOperations.beginOperation
    > = null;

    act(() => {
      token = sharedOperations.beginOperation(
        "update",
        [30],
      );
    });

    expect(token).not.toBeNull();

    expect(
      saveButton().props.accessibilityState.disabled,
    ).toBe(true);

    fireEvent.press(saveButton());

    expect(moveWrite).not.toHaveBeenCalled();
    expect(assignWrite).not.toHaveBeenCalled();

    expect(view.onTransferred)
      .not.toHaveBeenCalled();

    act(() => {
      sharedOperations.finishOperation(
        token!,
        "verified",
      );
    });

    expect(
      saveButton().props.accessibilityState.disabled,
    ).toBe(false);
  });

  it("retains uncertainty after closing and reopening", async () => {
    const view = await prepare();

    moveWrite.mockRejectedValueOnce(
      new Error("Network failure"),
    );

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveUncertain,
    );

    expect(sharedOperations.phase).toBe("uncertain");
    expect(sharedOperations.isOperationBlocked()).toBe(true);

    fireEvent.press(
      screen.getByText(de.contentTransfer.close),
    );

    await openPreview();
    await selectTarget();

    expect(
      screen.getByText(de.contentTransfer.sharedUncertain),
    ).toBeTruthy();

    expect(
      saveButton().props.accessibilityState.disabled,
    ).toBe(true);

    fireEvent.press(saveButton());

    expect(moveWrite).toHaveBeenCalledTimes(1);

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("releases the shared lock after a preflight rejection", async () => {
    await prepare();

    backend.set(10, inventory([999]));

    fireEvent.press(saveButton());

    await screen.findByText(
      de.contentTransfer.saveAborted,
    );

    expect(sharedOperations.phase).toBe("idle");
    expect(sharedOperations.isOperationBlocked()).toBe(false);
    expect(moveWrite).not.toHaveBeenCalled();
    expect(assignWrite).not.toHaveBeenCalled();
  });

  it("retains uncertainty when the session changes during a write", async () => {
    const view = await prepare();
    const pending = deferred();

    moveWrite.mockReturnValueOnce(pending.promise);

    await act(async () => {
      fireEvent.press(saveButton());
    });

    expect(moveWrite).toHaveBeenCalledTimes(1);
    expect(sharedOperations.phase).toBe("running");

    state.api.authGeneration += 1;
    view.redraw();

    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
    });

    expect(sharedOperations.phase).toBe("uncertain");
    expect(sharedOperations.isOperationBlocked()).toBe(true);

    expect(view.onTransferred)
      .not.toHaveBeenCalled();
  });

  it("keeps the production write policy disabled", () => {
    const productionPolicy = jest.requireActual(
      "../src/template/editor/adapters/backendContentTransferPolicyV2",
    );

    expect(
      productionPolicy.CONTENT_TRANSFER_WRITES_ENABLED,
    ).toBe(false);
  });
});
