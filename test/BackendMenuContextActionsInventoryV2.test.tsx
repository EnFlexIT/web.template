
// Mock the native theme runtime in Jest.
// Keep the actual dialog components and assertions intact.
jest.mock("react-native-unistyles", () => {
  const theme = {
    colors: {
      primary: "#007aff",
      background: "#f2f2f2",
      card: "#ffffff",
      text: "#1c1c1e",
      border: "#cccccc",
      notification: "#ff3b30",
      highlight: "#007aff",
    },
    info: {
      screenMargin: 16,
    },
  };

  return {
    useUnistyles: () => ({ theme }),
    StyleSheet: {
      create: (definition: any) =>
        typeof definition === "function"
          ? definition(theme)
          : definition,
    },
  };
});

jest.mock(
  "@/template/components/design-system/ui-elements/ActionButton",
  () => {
    const React = require("react");
    const { Pressable, Text } = require("react-native");

    return {
      ActionButton: ({
        label,
        onPress,
        disabled,
        testID,
      }: any) =>
        React.createElement(
          Pressable,
          {
            onPress: disabled ? undefined : onPress,
            disabled,
            testID,
            accessibilityRole: "button",
            accessibilityState: {
              disabled: Boolean(disabled),
            },
          },
          React.createElement(Text, null, label),
        ),
    };
  },
);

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

import { useStore } from "react-redux";
import { useNavigation } from "@react-navigation/native";

import { useAppSelector } from
  "../src/template/state/store/useAppSelector";

import { selectCanEditInUiPreview } from
  "../src/template/state/authorization/selectUiPreviewMode";

import { selectBackendContentWriteContext } from
  "../src/template/editor/adapters/updateBackendContentElementFromStore";

import { BackendMenuContextActionsV2 } from
  "../src/template/editor/components/BackendMenuContextActionsV2";

const de = require("../assets/locales/de/Editor.json");
const en = require("../assets/locales/en/Editor.json");

jest.mock("react-redux", () => ({
  useStore: jest.fn(),
  useDispatch: Object.assign(
    jest.fn(() => jest.fn()),
    { withTypes: jest.fn(() => jest.fn()) },
  ),
  useSelector: jest.fn(),
}));

jest.mock("@react-navigation/native", () => ({
  useNavigation: jest.fn(),
}));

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
  "../src/template/components/design-system/ui-elements/TextInput",
  () => ({ TextInput: () => null }),
);

jest.mock(
  "../src/template/components/design-system/ui-elements/BaseModal",
  () => ({
    BaseModal: ({
      visible,
      children,
    }: {
      visible: boolean;
      children: React.ReactNode;
    }) => visible ? children : null,
  }),
);

jest.mock(
  "../src/template/components/design-system/ui-elements/Dropdown",
  () => {
    const React = require("react");
    const { Pressable, Text, View } = require("react-native");

    return {
      Dropdown: (props: {
        onChange: (value: string) => void;
      }) =>
        React.createElement(
          View,
          null,
          ...["create", "move"].map(action =>
            React.createElement(
              Pressable,
              {
                key: action,
                testID: "action-" + action,
                onPress: () => props.onChange(action),
              },
              React.createElement(Text, null, action),
            ),
          ),
        ),
    };
  },
);

jest.mock(
  "../src/template/editor/components/BackendMenuCreateDialogV2",
  () => {
    const React = require("react");
    const { View, Text, Pressable } = require("react-native");

    return {
      BackendMenuCreateDialogV2: (props: any) =>
        props.visible
          ? React.createElement(
              View,
              { testID: "create-dialog" },
              React.createElement(
                Text,
                { testID: "create-parent" },
                props.parentCaption,
              ),
              React.createElement(
                Text,
                { testID: "create-error" },
                props.parentError,
              ),
              React.createElement(
                Text,
                { testID: "create-loading" },
                String(props.loading),
              ),
              React.createElement(
                Text,
                { testID: "create-submit-enabled" },
                String(Boolean(props.onSubmit)),
              ),
              React.createElement(
                Pressable,
                {
                  testID: "create-close",
                  onPress: props.onClose,
                },
                React.createElement(Text, null, "Close"),
              ),
            )
          : null,
    };
  },
);

const getAllMenus = jest.fn();
const getMenus = jest.fn();
const updateMenu = jest.fn();
const createMenu = jest.fn();
const deleteMenu = jest.fn();

const menus = [
  {
    menuId: 10,
    caption: "Root",
    position: 1,
    isHeadMenu: true,
  },
  {
    menuId: 20,
    parentId: 10,
    caption: "Selected menu",
    position: 1,
    isHeadMenu: false,
  },
  {
    menuId: 30,
    parentId: 10,
    caption: "Hidden sibling",
    position: 2,
    isHeadMenu: false,
  },
  {
    menuId: 40,
    parentId: 20,
    caption: "Hidden child",
    position: 1,
    isHeadMenu: false,
  },
];

let state: any;

function response(items = menus) {
  return { data: { menuList: items } };
}

function deferred() {
  let resolve!: (value: any) => void;

  const promise = new Promise<any>(done => {
    resolve = done;
  });

  return { promise, resolve };
}

async function mount() {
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

  let menuId = 20;

  const element = () => (
    <I18nextProvider i18n={instance}>
      <BackendMenuContextActionsV2
        menuId={menuId}
        canAddSubmenu
      />
    </I18nextProvider>
  );

  const view = render(element());

  return {
    instance,
    redraw: (nextMenuId = menuId) => {
      menuId = nextMenuId;
      view.rerender(element());
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();

  getAllMenus.mockReset();
  getAllMenus.mockResolvedValue(response());

  state = {
    language: { language: "de" },
    backendRoles: {
      status: "ready",
      roles: ["EDITOR"],
    },
    previewAllowed: true,
    api: {
      ip: "https://example.invalid",
      authGeneration: 1,
      isLoggedIn: true,
      isLoggingOut: false,
      isSwitchingServer: false,
      dynamic_content_api_v2: {
        defaultApi: {
          getAllMenus,
          getMenus,
          updateMenu,
          createMenu,
          deleteMenu,
        },
      },
    },
  };

  (useStore as unknown as jest.Mock)
    .mockReturnValue({
      getState: () => state,
    });

  (useNavigation as jest.Mock)
    .mockReturnValue({
      navigate: jest.fn(),
    });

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
  expect(getMenus).not.toHaveBeenCalled();
  expect(updateMenu).not.toHaveBeenCalled();
  expect(createMenu).not.toHaveBeenCalled();
  expect(deleteMenu).not.toHaveBeenCalled();
});

describe("Backend menu inventory dialog integration", () => {
  it("loads the complete inventory for submenu creation", async () => {
    await mount();

    fireEvent.press(screen.getByTestId("action-create"));

    await screen.findByText("Selected menu");

    expect(getAllMenus).toHaveBeenCalledTimes(1);
    expect(getAllMenus).toHaveBeenCalledWith("de");

    expect(
      screen.getByTestId("create-submit-enabled").props.children,
    ).toBe("false");
  });

  it("includes hidden siblings in the Move dialog", async () => {
    await mount();

    fireEvent.press(screen.getByTestId("action-move"));

    await screen.findByText(/Hidden sibling/);

    expect(getAllMenus).toHaveBeenCalledTimes(1);

    expect(
      screen.getByText(de.menuErrors.fullInventoryRequired),
    ).toBeTruthy();
  });

  it("rejects invalid child positions during creation", async () => {
    getAllMenus.mockResolvedValueOnce(response([
      ...menus.slice(0, 3),
      { ...menus[3], position: 2 },
    ]));

    await mount();

    fireEvent.press(screen.getByTestId("action-create"));

    await screen.findByText(de.create.invalidPositions);
  });

  it("fails closed when Create inventory is unavailable", async () => {
    getAllMenus.mockRejectedValueOnce(new Error("HTTP 503"));

    await mount();

    fireEvent.press(screen.getByTestId("action-create"));

    await screen.findByText(de.create.loadError);
  });

  it("localizes Move loading errors without fallback", async () => {
    getAllMenus.mockRejectedValueOnce(new Error("HTTP 503"));

    const view = await mount();

    fireEvent.press(screen.getByTestId("action-move"));

    await screen.findByText(de.menuErrors.moveTargetsUnavailable);

    await act(async () => {
      await view.instance.changeLanguage("en");
    });

    expect(
      screen.getByText(en.menuErrors.moveTargetsUnavailable),
    ).toBeTruthy();

    expect(screen.queryByText("HTTP 503")).toBeNull();
  });

  it("discards a pending Create response after closing", async () => {
    const pending = deferred();

    getAllMenus.mockReturnValueOnce(pending.promise);

    await mount();

    fireEvent.press(screen.getByTestId("action-create"));
    fireEvent.press(screen.getByTestId("create-close"));

    await act(async () => {
      pending.resolve(response());
      await pending.promise;
    });

    expect(screen.queryByTestId("create-dialog")).toBeNull();

    fireEvent.press(screen.getByTestId("action-create"));

    await screen.findByText("Selected menu");

    expect(getAllMenus).toHaveBeenCalledTimes(2);
  });

  it.each([
    "role",
    "logout",
    "server",
    "generation",
    "client",
    "preview",
    "menu",
    "language",
  ])(
    "discards pending Move data after %s change",
    async change => {
      const pending = deferred();

      getAllMenus.mockReturnValueOnce(pending.promise);

      const view = await mount();

      fireEvent.press(screen.getByTestId("action-move"));

      expect(getAllMenus).toHaveBeenCalledTimes(1);

      switch (change) {
        case "role":
          state.backendRoles.roles = ["USER"];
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
          state.api.dynamic_content_api_v2.defaultApi = {
            getAllMenus,
            getMenus,
            updateMenu,
          };
          break;
        case "preview":
          state.previewAllowed = false;
          break;
        case "language":
          state.language.language = "en";
          break;
      }

      view.redraw(change === "menu" ? 30 : 20);

      await act(async () => {
        pending.resolve(response());
        await pending.promise;
      });

      expect(
        screen.queryByText(/Hidden sibling/),
      ).toBeNull();

      expect(
        screen.queryByText(de.menuActions.moveTitle),
      ).toBeNull();
    },
  );

  it("closes loaded Create data after a menu change", async () => {
    const view = await mount();

    fireEvent.press(screen.getByTestId("action-create"));

    await screen.findByText("Selected menu");

    view.redraw(30);

    expect(screen.queryByTestId("create-dialog")).toBeNull();

    fireEvent.press(screen.getByTestId("action-create"));

    await screen.findByText("Hidden sibling");
  });

  it("does not reopen a loaded Move dialog after role recovery", async () => {
    const view = await mount();

    fireEvent.press(screen.getByTestId("action-move"));

    await screen.findByText(/Hidden sibling/);

    state.backendRoles.roles = ["USER"];
    view.redraw();

    state.backendRoles.roles = ["EDITOR"];
    view.redraw();

    expect(screen.queryByText(/Hidden sibling/)).toBeNull();

    expect(
      screen.queryByText(de.menuActions.moveTitle),
    ).toBeNull();
  });
});

describe("Structural menu write protection", () => {
  it("keeps saving disabled after a valid reorder selection", async () => {
    await mount();

    fireEvent.press(screen.getByTestId("action-move"));

    await screen.findByText(/Hidden sibling/);

    fireEvent.press(
      screen.getByTestId("backend-menu-move-down"),
    );

    const button = screen.getByTestId(
      "backend-menu-move-save",
    );

    expect(button.props.accessibilityState.disabled)
      .toBe(true);

    fireEvent.press(button);

    expect(updateMenu).not.toHaveBeenCalled();
    expect(getAllMenus).toHaveBeenCalledTimes(1);
  });

  it("translates Move controls without losing the preview", async () => {
    const view = await mount();

    fireEvent.press(screen.getByTestId("action-move"));

    await screen.findByText(/Hidden sibling/);

    expect(
      screen.getByText(de.menuActions.reorderMode),
    ).toBeTruthy();

    expect(
      screen.getByText(de.menuActions.moveDown),
    ).toBeTruthy();

    await act(async () => {
      await view.instance.changeLanguage("en");
    });

    expect(
      screen.getByText(en.menuActions.reorderMode),
    ).toBeTruthy();

    expect(
      screen.getByText(en.menuActions.moveDown),
    ).toBeTruthy();

    expect(
      screen.getByText(en.menuActions.saveOrder),
    ).toBeTruthy();

    expect(
      screen.getByText(/Hidden sibling/),
    ).toBeTruthy();

    expect(
      screen.getByTestId("backend-menu-move-save")
        .props.accessibilityState.disabled,
    ).toBe(true);

    expect(getAllMenus).toHaveBeenCalledTimes(1);
  });

  it("keeps all new translation keys available in DE and EN", () => {
    const keys = [
      "reorderMode",
      "moveToMenu",
      "reorderDescription",
      "position",
      "moveUp",
      "moveDown",
      "resetOrder",
      "appendToTarget",
      "savingOrder",
      "saveOrder",
      "moveSaveUnverified",
      "moveSaveReloadFailed",
    ];

    for (const key of keys) {
      expect(typeof de.menuActions[key]).toBe("string");
      expect(typeof en.menuActions[key]).toBe("string");
      expect(de.menuActions[key].trim()).not.toBe("");
      expect(en.menuActions[key].trim()).not.toBe("");
    }
  });
});
