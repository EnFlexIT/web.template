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
      <BackendContentTransferV2
        sourceMenuId={sourceMenuId}
        elementId={elementId}
        originalSource={source}
        getState={getState}
      />
    </I18nextProvider>
  );

  const view = render(element());

  return {
    instance,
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

afterEach(() => {
  expect(move).not.toHaveBeenCalled();
  expect(assign).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});

describe("BackendContentTransferV2", () => {
  it("loads target menus and excludes the source", async () => {
    await mount();
    await openPreview();

    expect(loadMenus).toHaveBeenCalledTimes(1);

    expect(loadMenus).toHaveBeenCalledWith({
      getState,
    });

    expect(
      screen.queryByTestId("content-transfer-target-10"),
    ).toBeNull();

    expect(screen.getByText("Target B")).toBeTruthy();
  });

  it("shows the expected Move preview", async () => {
    await mount();
    await openPreview();
    await selectTarget();

    expect(screen.getByText("1. #41")).toBeTruthy();
    expect(screen.getByText("2. #43")).toBeTruthy();
    expect(screen.getByText("3. #42 ←")).toBeTruthy();

    expect(
      screen.getByText(de.contentTransfer.moveInfo),
    ).toBeTruthy();
  });

  it("preserves the source assignment in Assign mode", async () => {
    await mount();
    await openPreview();
    await selectTarget();

    fireEvent.press(
      screen.getByText(de.contentTransfer.assign),
    );

    expect(screen.getByText("2. #42")).toBeTruthy();
    expect(screen.getByText("3. #43")).toBeTruthy();
    expect(screen.getByText("3. #42 ←")).toBeTruthy();

    expect(
      screen.getByText(de.contentTransfer.assignInfo),
    ).toBeTruthy();
  });

  it("changes and bounds the destination position", async () => {
    await mount();
    await openPreview();
    await selectTarget();

    const earlier = () => fireEvent.press(
      screen.getByText(de.contentTransfer.earlier),
    );

    earlier();

    expect(screen.getByText("2. #42 ←")).toBeTruthy();

    earlier();
    earlier();

    expect(screen.getByText("1. #42 ←")).toBeTruthy();

    const button = screen.getByRole("button", {
      name: de.contentTransfer.earlier,
    });

    expect(
      button.props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("supports an empty destination", async () => {
    loadContent.mockResolvedValueOnce([]);

    await mount();
    await openPreview();
    await selectTarget();

    expect(screen.getByText("1. #42 ←")).toBeTruthy();
  });

  it("rejects an existing destination assignment", async () => {
    loadContent.mockResolvedValueOnce(
      inventory([51, 42]),
    );

    await mount();
    await openPreview();

    fireEvent.press(
      screen.getByTestId("content-transfer-target-20"),
    );

    await screen.findByText(
      de.contentTransfer.duplicate,
    );

    expect(
      screen.queryByText(de.contentTransfer.targetAfter),
    ).toBeNull();
  });

  it.each([
    {
      name: "zero-based",
      entries: [{ backendContentId: 51, position: 0 }],
    },
    {
      name: "position gap",
      entries: [{ backendContentId: 51, position: 2 }],
    },
    {
      name: "duplicate IDs",
      entries: inventory([51, 51]),
    },
    {
      name: "duplicate positions",
      entries: [
        { backendContentId: 51, position: 1 },
        { backendContentId: 52, position: 1 },
      ],
    },
  ])("rejects malformed target inventory: $name",
    async ({ entries }) => {
      loadContent.mockResolvedValueOnce(entries);

      await mount();
      await openPreview();

      fireEvent.press(
        screen.getByTestId("content-transfer-target-20"),
      );

      await screen.findByText(
        de.contentTransfer.invalidInventory,
      );
    },
  );

  it("rejects an invalid source before loading menus", async () => {
    await mount([
      { backendContentId: 42, position: 0 },
    ]);

    fireEvent.press(
      screen.getByText(de.contentTransfer.open),
    );

    await screen.findByText(
      de.contentTransfer.invalidInventory,
    );

    expect(loadMenus).not.toHaveBeenCalled();
  });

  it("fails closed when menu loading fails", async () => {
    loadMenus.mockRejectedValueOnce(
      new Error("HTTP 503"),
    );

    await mount();

    fireEvent.press(
      screen.getByText(de.contentTransfer.open),
    );

    await screen.findByText(
      de.contentTransfer.loadFailed,
    );

    expect(loadContent).not.toHaveBeenCalled();
  });

  it("fails closed when destination loading fails", async () => {
    loadContent.mockRejectedValueOnce(
      new Error("HTTP 503"),
    );

    await mount();
    await openPreview();

    fireEvent.press(
      screen.getByTestId("content-transfer-target-20"),
    );

    await screen.findByText(
      de.contentTransfer.loadFailed,
    );

    expect(screen.queryByText("HTTP 503")).toBeNull();
  });

  it("ignores an older destination response", async () => {
    const pending = deferred();

    loadContent.mockReturnValueOnce(pending.promise);

    await mount();
    await openPreview();

    fireEvent.press(
      screen.getByTestId("content-transfer-target-20"),
    );

    await selectTarget(30);

    expect(screen.getByText("1. #61")).toBeTruthy();

    await act(async () => {
      pending.resolve(inventory([999]));
      await pending.promise;
    });

    expect(screen.queryByText("1. #999")).toBeNull();
    expect(screen.getByText("1. #61")).toBeTruthy();
  });

  it("discards pending data after closing", async () => {
    const pending = deferred();

    loadContent.mockReturnValueOnce(pending.promise);

    await mount();
    await openPreview();

    fireEvent.press(
      screen.getByTestId("content-transfer-target-20"),
    );

    fireEvent.press(
      screen.getByText(de.contentTransfer.close),
    );

    await act(async () => {
      pending.resolve(inventory([999]));
      await pending.promise;
    });

    expect(
      screen.queryByTestId("backend-content-transfer-preview"),
    ).toBeNull();

    await openPreview();

    expect(screen.queryByText("1. #999")).toBeNull();
  });

  it.each([
    "role",
    "preview",
    "logout",
    "server",
    "generation",
    "client",
    "language",
    "menu",
    "element",
    "inventory",
  ])("invalidates pending data after %s change",
    async change => {
      const pending = deferred();

      loadContent.mockReturnValueOnce(pending.promise);

      const view = await mount();

      await openPreview();

      fireEvent.press(
        screen.getByTestId("content-transfer-target-20"),
      );

      switch (change) {
        case "role":
          state.backendRoles.roles = ["USER"];
          break;
        case "preview":
          state.previewAllowed = false;
          break;
        case "logout":
          state.api.isLoggingOut = true;
          break;
        case "server":
          state.api.ip = "https://other.invalid";
          break;
        case "generation":
          state.api.authGeneration += 1;
          break;
        case "client":
          state.api.dynamic_content_api_v2.defaultApi = {};
          break;
        case "language":
          state.language.language = "en";
          break;
      }

      view.redraw(
        change === "menu" ? 30 : 10,
        change === "element" ? 41 : 42,
        change === "inventory"
          ? inventory([42, 41, 43])
          : inventory([41, 42, 43]),
      );

      await act(async () => {
        pending.resolve(inventory([999]));
        await pending.promise;
      });

      expect(
        screen.queryByTestId(
          "backend-content-transfer-preview",
        ),
      ).toBeNull();

      expect(screen.queryByText("1. #999")).toBeNull();
    },
  );

  it("does not restore an old preview after role recovery", async () => {
    const view = await mount();

    await openPreview();
    await selectTarget();

    state.backendRoles.roles = ["USER"];
    view.redraw();

    state.backendRoles.roles = ["EDITOR"];
    view.redraw();

    expect(
      screen.queryByTestId("backend-content-transfer-preview"),
    ).toBeNull();

    expect(
      screen.getByText(de.contentTransfer.open),
    ).toBeTruthy();
  });

  it("keeps Move and Assign saving disabled", async () => {
    await mount();
    await openPreview();
    await selectTarget();

    for (const mode of ["move", "assign"] as const) {
      fireEvent.press(
        screen.getByText(de.contentTransfer[mode]),
      );

      const button = screen.getByRole("button", {
        name: de.contentTransfer.confirm,
      });

      expect(
        button.props.accessibilityState.disabled,
      ).toBe(true);

      fireEvent.press(button);
    }

    expect(move).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();

    expect(loadContent).toHaveBeenCalledTimes(1);
  });

  it("translates controls in DE and EN", async () => {
    const view = await mount();

    await openPreview();
    await selectTarget();

    await act(async () => {
      await view.instance.changeLanguage("en");
    });

    expect(screen.getByText(en.contentTransfer.assign))
      .toBeTruthy();

    expect(screen.getByText(en.contentTransfer.writeDisabled))
      .toBeTruthy();

    expect(screen.getByText(en.contentTransfer.targetAfter))
      .toBeTruthy();

    expect(
      screen.getByRole("button", {
        name: en.contentTransfer.confirm,
      }).props.accessibilityState.disabled,
    ).toBe(true);
  });

  it("keeps the same translation keys in both languages", () => {
    expect(
      Object.keys(de.contentTransfer).sort(),
    ).toEqual(
      Object.keys(en.contentTransfer).sort(),
    );
  });
});
