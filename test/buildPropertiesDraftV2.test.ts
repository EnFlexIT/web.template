import {
  buildPropertiesDraftV2,
  createPropertiesDraftV2,
  MAX_PROPERTY_ENTRIES,
  MAX_PROPERTY_KEY_LENGTH,
} from "../src/template/editor/adapters/buildPropertiesDraftV2";

import {
  mapBackendDisplayContentV2,
} from "../src/template/editor/adapters/mapBackendDisplayContentV2";

describe("Properties draft V2", () => {
  it("builds a renderable properties model", () => {
    const content = buildPropertiesDraftV2(
      createPropertiesDraftV2(),
    );

    expect(content).not.toBeNull();

    expect(
      mapBackendDisplayContentV2(content).kind,
    ).toBe("properties");

    expect(content?.propertyEntries.map(
      entry => entry.valueType,
    )).toEqual([
      "STRING",
      "DOUBLE",
      "INTEGER",
      "LONG",
      "BOOLEAN",
    ]);
  });

  it("supports empty properties", () => {
    expect(
      buildPropertiesDraftV2({ entries: [] })
        ?.propertyEntries,
    ).toEqual([]);
  });

  it("rejects empty keys", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[0].key = " ";

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects duplicate trimmed keys", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[1].key =
      ` ${draft.entries[0].key} `;

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects duplicate local IDs", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[1].id = draft.entries[0].id;

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects invalid local IDs", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[0].id = 0;

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects excessive key lengths", () => {
    const draft = createPropertiesDraftV2();

    draft.entries[0].key =
      "A".repeat(MAX_PROPERTY_KEY_LENGTH + 1);

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("normalizes decimal comma values", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[1].value = "1250,5";

    expect(
      buildPropertiesDraftV2(draft)
        ?.propertyEntries[1].value,
    ).toBe("1250.5");
  });

  it("preserves full LONG precision", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[3].value = "9223372036854775807";

    expect(
      buildPropertiesDraftV2(draft)
        ?.propertyEntries[3].value,
    ).toBe("9223372036854775807");
  });

  it("rejects overflowing INTEGER values", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[2].value = "2147483648";

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects overflowing LONG values", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[3].value = "9223372036854775808";

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects invalid BOOLEAN values", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[4].value = "yes";

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("rejects excessive entry counts", () => {
    const draft = {
      entries: Array.from({
        length: MAX_PROPERTY_ENTRIES + 1,
      }, (_, i) => ({
        id: i + 1,
        key: `key-${i}`,
        value: "value",
        valueType: "STRING" as const,
      })),
    };

    expect(buildPropertiesDraftV2(draft)).toBeNull();
  });

  it("does not mutate the source draft", () => {
    const draft = createPropertiesDraftV2();
    const before = JSON.stringify(draft);

    buildPropertiesDraftV2(draft);

    expect(JSON.stringify(draft)).toBe(before);
  });

  it("does not construct persistent backend IDs", () => {
    const content = buildPropertiesDraftV2(
      createPropertiesDraftV2(),
    );

    expect(content).not.toHaveProperty("uniqueContentId");
    expect(content).not.toHaveProperty("menuId");
    expect(content?.propertyEntries[0])
      .not.toHaveProperty("id");
  });
});