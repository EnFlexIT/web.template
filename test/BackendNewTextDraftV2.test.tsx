import { act as contentI18nAct } from "@testing-library/react-native";
import { createInstance as createContentTestI18n } from "i18next";
import { initReactI18next as contentTestReactI18n } from "react-i18next";
import deContentEditor from "../assets/locales/de/Editor.json";
import enContentEditor from "../assets/locales/en/Editor.json";

const contentTestI18n = createContentTestI18n();

beforeAll(async () => {
  await contentTestI18n.use(contentTestReactI18n).init({
    lng: "de",
    fallbackLng: false,
    defaultNS: "Editor",
    ns: ["Editor"],
    resources: {
      de: { Editor: deContentEditor },
      en: { Editor: enContentEditor },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });
});

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { BackendNewTextDraftV2 } from "../src/template/editor/components/BackendNewTextDraftV2";

jest.mock("../src/template/state/store/useAppSelector", () => ({
  useAppSelector: jest.fn(),
}));

jest.mock("../src/template/editor/utils/sanitizeContentHtml", () => ({
  sanitizeContentHtml: (html: string) => html,
}));

jest.mock("../src/template/editor/components/ContentTextBlockEditor", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  return {
    ContentTextBlockEditor: ({ onChange, blockId, html }: any) =>
      React.createElement(Pressable, {
        onPress: () => onChange(blockId, "<p>Mein Entwurf</p>"),
      }, React.createElement(Text, null, `TipTap: ${html}`)),
  };
});

jest.mock("../src/template/components/design-system/ui-elements/ActionButton", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  return {
    ActionButton: ({
      label,
      onPress,
      disabled = false,
    }: any) =>
      React.createElement(
        Pressable,
        {
          onPress: disabled ? undefined : onPress,
          disabled,
          accessibilityRole: "button",
          accessibilityState: { disabled },
        },
        React.createElement(Text, null, label),
      ),
  };
});

jest.mock("../src/template/components/design-system/themed/ThemedText", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { ThemedText: ({ children }: any) => React.createElement(Text, null, children) };
});

describe("BackendNewTextDraftV2 Tiptap reuse", () => {
  it("preserves an edited draft across DE and EN language changes", async () => {
    render(
      <BackendNewTextDraftV2
        menuId={10003}
        position={1}
        getState={() => ({} as any)}
        onSaved={async () => {}}
      />
    );

    fireEvent.press(screen.getByText("Neuer Text"));
    fireEvent.press(screen.getByText("TipTap: <p></p>"));

    expect(screen.getByText("TipTap: <p>Mein Entwurf</p>")).toBeTruthy();
    expect(screen.getByText("Entwurf verwerfen")).toBeTruthy();

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(screen.getByText("Discard draft")).toBeTruthy();
      expect(screen.getByText("Save")).toBeTruthy();
      expect(screen.getByText("TipTap: <p>Mein Entwurf</p>")).toBeTruthy();
      expect(screen.queryByText("Entwurf verwerfen")).toBeNull();
    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }

    expect(screen.getByText("Entwurf verwerfen")).toBeTruthy();
    expect(screen.getByText("Speichern")).toBeTruthy();
    expect(screen.getByText("TipTap: <p>Mein Entwurf</p>")).toBeTruthy();
  });

  it("uses the existing rich text editor instead of a raw HTML text input", () => {
    render(<BackendNewTextDraftV2 menuId={10003} position={1} getState={() => ({} as any)} onSaved={async () => {}} />);
    fireEvent.press(screen.getByText("Neuer Text"));
    expect(screen.getByText("TipTap: <p></p>")).toBeTruthy();
    expect(screen.queryByText("Vorschau anzeigen")).toBeNull();
    expect(screen.queryByText("Im Backend speichern")).toBeNull();
  });
  it("does not use a separate preview button", () => {
    render(<BackendNewTextDraftV2 menuId={10003} position={1} getState={() => ({} as any)} onSaved={async () => {}} />);
    fireEvent.press(screen.getByText("Neuer Text"));
    expect(screen.queryByText("Vorschau anzeigen")).toBeNull();
  });
  it("updates the local draft and supports discard without an API call", () => {
    render(<BackendNewTextDraftV2 menuId={10003} position={1} getState={() => ({} as any)} onSaved={async () => {}} />);
    fireEvent.press(screen.getByText("Neuer Text"));
    fireEvent.press(screen.getByText("TipTap: <p></p>"));
    expect(screen.getByText("TipTap: <p>Mein Entwurf</p>")).toBeTruthy();
    fireEvent.press(screen.getByText("Entwurf verwerfen"));
    fireEvent.press(screen.getByText("Neuer Text"));
    expect(screen.getByText("TipTap: <p></p>")).toBeTruthy();
  });
});

jest.mock("../src/template/editor/context/useCoordinatedTextOperationV2", () => ({
  useCoordinatedTextOperationV2: () => ({
    blocked: false,
    phase: "idle",
    start: jest.fn(),
    isMounted: () => true,
  }),
}));

describe("Backend content type selection V2", () => {
  function mountSelection() {
    return render(
      <BackendNewTextDraftV2
        enableContentSelection
        menuId={10003}
        position={1}
        getState={() => ({} as any)}
        onSaved={async () => {}}
      />,
    );
  }

  function openSelection() {
    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );
  }

  it("offers all five content types", () => {
    mountSelection();
    openSelection();

    for (const label of [
      "Text",
      "Diagramm",
      "Tabelle",
      "Bild",
      "Eigenschaften",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  it("reuses the existing Tiptap text draft", () => {
    mountSelection();
    openSelection();
    fireEvent.press(screen.getByText("Text"));

    expect(
      screen.getByText("TipTap: <p></p>"),
    ).toBeTruthy();

    fireEvent.press(
      screen.getByText("Entwurf verwerfen"),
    );

    expect(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    ).toBeTruthy();
  });

  it.each([
    "Kreisdiagramm",
    "Balkendiagramm",
    "Liniendiagramm",
    "Zeitreihendiagramm",
    "Streudiagramm",
  ])("selects chart type %s without saving", label => {
    mountSelection();
    openSelection();

    fireEvent.press(screen.getByText("Diagramm"));
    fireEvent.press(screen.getByText(label));

    expect(
      screen.getByText(`Ausgew\u00e4hlt: ${label}`),
    ).toBeTruthy();

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeTruthy();
  });

  it.each([
    "Eigenschaften",
  ])("does not enable unverified writes for %s", label => {
    mountSelection();
    openSelection();
    fireEvent.press(screen.getByText(label));

    expect(
      screen.getByTestId("backend-properties-draft"),
    ).toBeTruthy();

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeTruthy();
  });

  it("supports back navigation and cancellation", () => {
    mountSelection();
    openSelection();

    fireEvent.press(screen.getByText("Diagramm"));
    fireEvent.press(screen.getByText("Kreisdiagramm"));
    fireEvent.press(
      screen.getByText("Zur\u00fcck zur Auswahl"),
    );

    expect(screen.getByText("Bild")).toBeTruthy();
    expect(
      screen.queryByText("Ausgew\u00e4hlt: Kreisdiagramm"),
    ).toBeNull();

    fireEvent.press(screen.getByText("Abbrechen"));

    expect(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    ).toBeTruthy();
  });

  it("preserves chart selection across language changes", async () => {
    mountSelection();
    openSelection();

    fireEvent.press(screen.getByText("Diagramm"));
    fireEvent.press(screen.getByText("Kreisdiagramm"));

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(
        screen.getByText("Selected: Pie chart"),
      ).toBeTruthy();

      expect(screen.getByText("Cancel")).toBeTruthy();

    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }

    expect(
      screen.getByText("Ausgew\u00e4hlt: Kreisdiagramm"),
    ).toBeTruthy();
  });
});

jest.mock(
  "../src/template/editor/components/BackendDisplayContentV2",
  () => {
    const React = require("react");
    const { Text } = require("react-native");

    return {
      BackendDisplayContentV2: ({ content }: any) =>
        React.createElement(
          Text,
          { testID: "chart-preview-mock" },
          JSON.stringify(content),
        ),
    };
  },
);

describe("Integrated chart draft V2", () => {
  function openChart() {
    render(
      <BackendNewTextDraftV2
        enableContentSelection
        menuId={10003}
        position={1}
        getState={() => ({} as any)}
        onSaved={async () => {}}
      />,
    );

    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );

    fireEvent.press(screen.getByText("Diagramm"));
    fireEvent.press(screen.getByText("Liniendiagramm"));
  }

  it("updates the preview when the title changes", () => {
    openChart();

    fireEvent.changeText(
      screen.getByTestId("chart-draft-title"),
      "Solar energy",
    );

    expect(
      screen.getByTestId("chart-preview-mock")
        .props.children,
    ).toContain("Solar energy");

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeTruthy();
  });

  it("rejects invalid numeric input", () => {
    openChart();

    fireEvent.changeText(
      screen.getByTestId("chart-draft-y-1"),
      "invalid",
    );

    expect(
      screen.queryByTestId("chart-preview-mock"),
    ).toBeNull();

    expect(
      screen.getByText(/Ung.ltige Datenpunkte/),
    ).toBeTruthy();
  });

  it("preserves edited points across language changes", async () => {
    openChart();

    fireEvent.changeText(
      screen.getByTestId("chart-draft-y-1"),
      "42",
    );

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(
        screen.getByText("Configure chart"),
      ).toBeTruthy();

      expect(
        screen.getByTestId("chart-draft-y-1")
          .props.value,
      ).toBe("42");

    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }
  });

  it("adds and removes data points", () => {
    openChart();

    fireEvent.press(
      screen.getByText("Datenpunkt hinzuf\u00fcgen"),
    );

    expect(
      screen.getByTestId("chart-draft-x-4"),
    ).toBeTruthy();

    const removeButtons = screen.getAllByText(
      "Datenpunkt entfernen",
    );

    fireEvent.press(
      removeButtons[removeButtons.length - 1],
    );

    expect(
      screen.queryByTestId("chart-draft-x-4"),
    ).toBeNull();
  });
});

jest.mock("react-native-unistyles", () => ({
  useUnistyles: () => ({
    theme: {
      colors: {
        text: "#202020",
        card: "#ffffff",
        border: "#cccccc",
      },
    },
  }),
}));

jest.mock(
  "../src/template/components/design-system/themed/ThemedTextInput",
  () => {
    const { TextInput } = require("react-native");
    return { ThemedTextInput: TextInput };
  },
);

describe("Integrated table draft V2", () => {
  function openTable() {
    render(
      <BackendNewTextDraftV2
        enableContentSelection
        menuId={10003}
        position={1}
        getState={() => ({} as any)}
        onSaved={async () => {}}
      />,
    );

    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );

    fireEvent.press(screen.getByText("Tabelle"));
  }

  it("opens a configurable local table", () => {
    openTable();

    expect(
      screen.getByTestId("backend-table-draft"),
    ).toBeTruthy();

    expect(
      screen.getByTestId("table-column-1")
        .props.value,
    ).toBe("A");

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeTruthy();
  });

  it("updates typed table values in the preview", () => {
    openTable();

    fireEvent.changeText(
      screen.getByTestId("table-cell-1-2"),
      "42,5",
    );

    expect(
      screen.getByTestId("chart-preview-mock")
        .props.children,
    ).toContain("42.5");
  });

  it("rejects invalid numeric cells", () => {
    openTable();

    fireEvent.changeText(
      screen.getByTestId("table-cell-1-2"),
      "invalid",
    );

    expect(
      screen.queryByTestId("chart-preview-mock"),
    ).toBeNull();
  });

  it("adds a row", () => {
    openTable();

    fireEvent.press(
      screen.getByText("Zeile hinzuf\u00fcgen"),
    );

    expect(
      screen.getByTestId("table-cell-3-1"),
    ).toBeTruthy();
  });

  it("adds a column and matching cells", () => {
    openTable();

    fireEvent.press(
      screen.getByText("Spalte hinzuf\u00fcgen"),
    );

    expect(
      screen.getByTestId("table-column-4"),
    ).toBeTruthy();

    expect(
      screen.getByTestId("table-cell-1-4"),
    ).toBeTruthy();
  });

  it("removes a column and its corresponding cells", () => {
    openTable();

    const buttons = screen.getAllByText(
      "Spalte entfernen",
    );

    fireEvent.press(buttons[0]);

    expect(
      screen.queryByTestId("table-column-1"),
    ).toBeNull();

    expect(
      screen.queryByTestId("table-cell-1-1"),
    ).toBeNull();
  });

  it("preserves values across language changes", async () => {
    openTable();

    fireEvent.changeText(
      screen.getByTestId("table-cell-1-2"),
      "123,5",
    );

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(
        screen.getByText("Configure table"),
      ).toBeTruthy();

      expect(
        screen.getByTestId("table-cell-1-2")
          .props.value,
      ).toBe("123,5");
    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }
  });
});

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: jest.fn(async () => ({
    canceled: true,
    assets: null,
  })),
}));

describe("Integrated image draft V2", () => {
  function openImage() {
    render(
      <BackendNewTextDraftV2
        enableContentSelection
        menuId={10003}
        position={1}
        getState={() => ({} as any)}
        onSaved={async () => {}}
      />,
    );

    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );

    fireEvent.press(screen.getByText("Bild"));
  }

  it("opens the local image editor without saving", () => {
    openImage();

    expect(
      screen.getByTestId("backend-image-draft"),
    ).toBeTruthy();

    expect(
      screen.getByText("Bild ausw\u00e4hlen"),
    ).toBeTruthy();

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeTruthy();
  });

  it("supports cancellation of the image draft", () => {
    openImage();

    fireEvent.press(screen.getByText("Abbrechen"));

    expect(
      screen.queryByTestId("backend-image-draft"),
    ).toBeNull();

    expect(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    ).toBeTruthy();
  });

  it("translates the image configuration", async () => {
    openImage();

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(
        screen.getByText("Configure image"),
      ).toBeTruthy();

      expect(
        screen.getByText("Select image"),
      ).toBeTruthy();

    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }
  });
});

describe("Integrated properties draft V2", () => {
  function openProperties() {
    render(
      <BackendNewTextDraftV2
        enableContentSelection
        menuId={10003}
        position={1}
        getState={() => ({} as any)}
        onSaved={async () => {}}
      />,
    );

    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );

    fireEvent.press(screen.getByText("Eigenschaften"));
  }

  it("opens a configurable local properties draft", () => {
    openProperties();

    expect(
      screen.getByTestId("backend-properties-draft"),
    ).toBeTruthy();

    expect(
      screen.getByTestId("property-key-1")
        .props.value,
    ).toBe("System");

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    expect(
      screen.getByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeTruthy();
  });

  it("updates property values in the preview", () => {
    openProperties();

    fireEvent.changeText(
      screen.getByTestId("property-value-2"),
      "42,5",
    );

    expect(
      screen.getByTestId("chart-preview-mock")
        .props.children,
    ).toContain("42.5");
  });

  it("updates property keys", () => {
    openProperties();

    fireEvent.changeText(
      screen.getByTestId("property-key-1"),
      "Application",
    );

    expect(
      screen.getByTestId("chart-preview-mock")
        .props.children,
    ).toContain("Application");
  });

  it("rejects invalid typed values", () => {
    openProperties();

    fireEvent.changeText(
      screen.getByTestId("property-value-2"),
      "invalid",
    );

    expect(
      screen.queryByTestId("chart-preview-mock"),
    ).toBeNull();
  });

  it("rejects duplicate keys", () => {
    openProperties();

    fireEvent.changeText(
      screen.getByTestId("property-key-2"),
      "System",
    );

    expect(
      screen.queryByTestId("chart-preview-mock"),
    ).toBeNull();
  });

  it("adds a property", () => {
    openProperties();

    fireEvent.press(
      screen.getByText("Eigenschaft hinzuf\u00fcgen"),
    );

    expect(
      screen.getByTestId("property-key-6"),
    ).toBeTruthy();

    expect(
      screen.getByTestId("property-value-6"),
    ).toBeTruthy();
  });

  it("removes a property", () => {
    openProperties();

    const buttons = screen.getAllByText(
      "Eigenschaft entfernen",
    );

    fireEvent.press(buttons[0]);

    expect(
      screen.queryByTestId("property-key-1"),
    ).toBeNull();
  });

  it("updates a BOOLEAN value", () => {
    openProperties();

    fireEvent.press(screen.getByText("Nein"));

    const content = JSON.parse(
      screen.getByTestId("chart-preview-mock")
        .props.children,
    );

    expect(content.propertyEntries[4].value)
      .toBe("false");
  });

  it("preserves values across language changes", async () => {
    openProperties();

    fireEvent.changeText(
      screen.getByTestId("property-value-2"),
      "42,5",
    );

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(
        screen.getByText("Configure properties"),
      ).toBeTruthy();

      expect(
        screen.getByTestId("property-value-2")
          .props.value,
      ).toBe("42,5");

    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }
  });

  it("discards the properties draft on cancellation", () => {
    openProperties();

    fireEvent.press(screen.getByText("Abbrechen"));

    expect(
      screen.queryByTestId("backend-properties-draft"),
    ).toBeNull();

    expect(
      screen.queryByTestId("chart-preview-mock"),
    ).toBeNull();
  });
});


describe("Local PieChart and BarChart persistence availability V2", () => {
  function openLocalChart(
    label = "Kreisdiagramm",
    server = "http://localhost:8080",
    menuId = 10003,
  ) {
    render(
      <BackendNewTextDraftV2
        enableContentSelection
        menuId={menuId}
        position={6}
        getState={() => ({
          api: {
            ip: server,
          },
        } as any)}
        onSaved={async () => {}}
      />,
    );

    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );

    fireEvent.press(screen.getByText("Diagramm"));
    fireEvent.press(screen.getByText(label));
  }

  it("enables save for a valid local PieChart", () => {
    openLocalChart();

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: false,
      }),
    ).toBeTruthy();

    expect(
      screen.queryByText(
        "Die Backend-Speicherung ist noch nicht freigegeben.",
      ),
    ).toBeNull();
  });

  it("disables save for invalid values and enables it after correction", () => {
    openLocalChart();

    fireEvent.changeText(
      screen.getByTestId("chart-draft-y-1"),
      "invalid",
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    fireEvent.changeText(
      screen.getByTestId("chart-draft-y-1"),
      "100",
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: false,
      }),
    ).toBeTruthy();
  });

  it("enables save for a valid local BarChart", () => {
    openLocalChart("Balkendiagramm");

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: false,
      }),
    ).toBeTruthy();
  });

  it("rejects invalid BarChart values and accepts correction", () => {
    openLocalChart("Balkendiagramm");

    fireEvent.changeText(
      screen.getByTestId("chart-draft-y-1"),
      "invalid",
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();

    fireEvent.changeText(
      screen.getByTestId("chart-draft-y-1"),
      "450",
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: false,
      }),
    ).toBeTruthy();
  });

  it("rejects BarChart writes on remote servers", () => {
    openLocalChart(
      "Balkendiagramm",
      "https://example.com",
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();
  });

  it("rejects BarChart writes in other menus", () => {
    openLocalChart(
      "Balkendiagramm",
      "http://localhost:8080",
      10211,
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();
  });

  it.each([
    "Liniendiagramm",
    "Zeitreihendiagramm",
    "Streudiagramm",
  ])("keeps local %s writes disabled", label => {
    openLocalChart(label);

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();
  });

  it("rejects a remote server", () => {
    openLocalChart(
      "Kreisdiagramm",
      "https://example.com",
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();
  });

  it("rejects other menus", () => {
    openLocalChart(
      "Kreisdiagramm",
      "http://localhost:8080",
      10211,
    );

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: true,
      }),
    ).toBeTruthy();
  });

  it("preserves local save availability across language changes", async () => {
    openLocalChart();

    try {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("en");
      });

      expect(
        screen.getByRole("button", {
          name: "Save",
          disabled: false,
        }),
      ).toBeTruthy();
    } finally {
      await contentI18nAct(async () => {
        await contentTestI18n.changeLanguage("de");
      });
    }

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: false,
      }),
    ).toBeTruthy();
  });

  it("allows a new local chart after cancellation", () => {
    openLocalChart();

    fireEvent.press(screen.getByText("Abbrechen"));

    fireEvent.press(
      screen.getByText("Neuen Inhalt hinzuf\u00fcgen"),
    );

    fireEvent.press(screen.getByText("Diagramm"));
    fireEvent.press(screen.getByText("Kreisdiagramm"));

    expect(
      screen.getByRole("button", {
        name: "Speichern",
        disabled: false,
      }),
    ).toBeTruthy();
  });
});
