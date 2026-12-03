import React from "react";
import { Pressable, Text } from "react-native";

import {
  act,
  fireEvent,
  render,
  screen,
} from "@testing-library/react-native";

import { useAppSelector } from
  "../src/template/state/store/useAppSelector";

import {
  BackendContentLivePreviewProvider,
  useBackendLiveContent,
  type BackendStructuredDraftPreviewV2,
} from "../src/template/editor/context/BackendContentLivePreviewContext";

jest.mock(
  "../src/template/state/store/useAppSelector",
  () => ({
    useAppSelector: jest.fn(),
  }),
);

const mockSelector =
  useAppSelector as unknown as jest.Mock;

const initialApi = {
  ip: "https://test.invalid",
  authGeneration: 1,
  isLoggedIn: true,
  isLoggingOut: false,
  isSwitchingServer: false,
};

let api = { ...initialApi };

type Kind = BackendStructuredDraftPreviewV2["kind"];

let capturedSetter:
  | ReturnType<
      typeof useBackendLiveContent
    >["setLiveStructuredDraft"]
  | undefined;

function Workspace() {
  const {
    getLiveStructuredDraft,
    setLiveStructuredDraft,
  } = useBackendLiveContent();

  capturedSetter = setLiveStructuredDraft;

  const kinds: Kind[] = [
    "chart",
    "table",
    "image",
    "properties",
  ];

  return (
    <>
      {kinds.map(kind => (
        <Pressable
          key={kind}
          testID={`write-${kind}`}
          onPress={() =>
            setLiveStructuredDraft?.(10003, {
              kind,
              content: { sample: kind },
            })
          }
        >
          <Text>{kind}</Text>
        </Pressable>
      ))}

      <Pressable
        testID="clear-current"
        onPress={() =>
          setLiveStructuredDraft?.(10003, null)
        }
      >
        <Text>Clear current</Text>
      </Pressable>

      <Pressable
        testID="clear-other"
        onPress={() =>
          setLiveStructuredDraft?.(10004, null)
        }
      >
        <Text>Clear other</Text>
      </Pressable>

      <Text testID="current-preview">
        {JSON.stringify(
          getLiveStructuredDraft?.(10003) ?? null,
        )}
      </Text>

      <Text testID="other-preview">
        {JSON.stringify(
          getLiveStructuredDraft?.(10004) ?? null,
        )}
      </Text>
    </>
  );
}

function content() {
  return (
    <BackendContentLivePreviewProvider>
      <Workspace />
    </BackendContentLivePreviewProvider>
  );
}

function preview() {
  return JSON.parse(
    screen.getByTestId("current-preview")
      .props.children,
  );
}

function write(kind: Kind) {
  fireEvent.press(
    screen.getByTestId(`write-${kind}`),
  );
}

describe("Structured preview isolation V2", () => {
  beforeEach(() => {
    api = { ...initialApi };
    capturedSetter = undefined;

    mockSelector.mockImplementation(
      selector => selector({ api }),
    );
  });

  it("isolates all four structured content types by menu", () => {
    render(content());

    const kinds: Kind[] = [
      "chart",
      "table",
      "image",
      "properties",
    ];

    for (const kind of kinds) {
      write(kind);

      expect(preview()).toEqual({
        kind,
        content: { sample: kind },
      });

      expect(
        screen.getByTestId("other-preview")
          .props.children,
      ).toBe("null");
    }
  });

  it("clears the current draft explicitly", () => {
    render(content());

    write("chart");

    fireEvent.press(
      screen.getByTestId("clear-current"),
    );

    expect(preview()).toBeNull();
  });

  it("does not clear another menu's draft", () => {
    render(content());

    write("table");

    fireEvent.press(
      screen.getByTestId("clear-other"),
    );

    expect(preview()?.kind).toBe("table");
  });

  it("clears drafts after logout", () => {
    const tree = render(content());

    write("image");

    api = { ...api, isLoggedIn: false };
    tree.rerender(content());

    expect(preview()).toBeNull();

    write("chart");
    expect(preview()).toBeNull();
  });

  it("clears drafts when logout begins", () => {
    const tree = render(content());

    write("properties");

    api = { ...api, isLoggingOut: true };
    tree.rerender(content());

    expect(preview()).toBeNull();

    write("table");
    expect(preview()).toBeNull();
  });

  it("clears drafts during a server switch", () => {
    const tree = render(content());

    write("chart");

    api = {
      ...api,
      isSwitchingServer: true,
    };

    tree.rerender(content());

    expect(preview()).toBeNull();

    write("image");
    expect(preview()).toBeNull();
  });

  it("rejects stale writers after server change", () => {
    const tree = render(content());

    write("image");

    const oldSetter = capturedSetter;

    api = {
      ...api,
      ip: "https://other.invalid",
    };

    tree.rerender(content());

    expect(preview()).toBeNull();

    act(() => {
      oldSetter?.(10003, {
        kind: "image",
        content: { stale: true },
      });
    });

    expect(preview()).toBeNull();

    write("properties");
    expect(preview()?.kind).toBe("properties");
  });

  it("isolates different authentication generations", () => {
    const tree = render(content());

    write("table");

    const oldSetter = capturedSetter;

    api = {
      ...api,
      authGeneration: 2,
    };

    tree.rerender(content());

    expect(preview()).toBeNull();

    act(() => {
      oldSetter?.(10003, {
        kind: "table",
        content: { stale: true },
      });
    });

    expect(preview()).toBeNull();
  });

  it("rejects invalid menu IDs", () => {
    render(content());

    write("chart");

    act(() => {
      for (const menuId of [
        0,
        -1,
        1.5,
        NaN,
        Infinity,
      ]) {
        capturedSetter?.(menuId, {
          kind: "image",
          content: {},
        });
      }
    });

    expect(preview()?.kind).toBe("chart");
  });
});