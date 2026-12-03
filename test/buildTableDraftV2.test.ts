import {
  buildTableDraftV2,
  createTableDraftV2,
  normalizeTableDraftValue,
  defaultTableValue,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  type TableValueType,
} from "../src/template/editor/adapters/buildTableDraftV2";

import {
  mapBackendDisplayContentV2,
} from "../src/template/editor/adapters/mapBackendDisplayContentV2";

describe("Table draft V2", () => {
  it("builds a renderable table", () => {
    const content = buildTableDraftV2(
      createTableDraftV2(),
    );

    expect(content).not.toBeNull();

    expect(
      mapBackendDisplayContentV2(content).kind,
    ).toBe("table");

    expect(content?.header).toEqual(["A", "B", "C"]);

    expect(content?.dataType).toEqual([
      "STRING",
      "DOUBLE",
      "BOOLEAN",
    ]);
  });

  it.each([
    ["STRING", "00123", "00123"],
    ["STRING", "", ""],
    ["BOOLEAN", "TRUE", "true"],
    ["BOOLEAN", "false", "false"],
    ["INTEGER", "+0012", "12"],
    ["INTEGER", "-2147483648", "-2147483648"],
    ["INTEGER", "2147483647", "2147483647"],
    ["LONG", "9223372036854775807", "9223372036854775807"],
    ["LONG", "-9223372036854775808", "-9223372036854775808"],
    ["DOUBLE", "12,5", "12.5"],
    ["DOUBLE", "12.5", "12.5"],
    ["DOUBLE", "1e3", "1e3"],
    ["DOUBLE", "0e10", "0e10"],
  ])("normalizes %s %s", (type, input, expected) => {
    expect(
      normalizeTableDraftValue(
        input,
        type as TableValueType,
      ),
    ).toBe(expected);
  });

  it.each([
    ["INTEGER", "2147483648"],
    ["INTEGER", "-2147483649"],
    ["INTEGER", "1.5"],
    ["LONG", "9223372036854775808"],
    ["LONG", "-9223372036854775809"],
    ["LONG", "1e3"],
    ["BOOLEAN", "yes"],
    ["BOOLEAN", "1"],
    ["DOUBLE", "NaN"],
    ["DOUBLE", "Infinity"],
    ["DOUBLE", "1e999"],
    ["DOUBLE", "1e-999"],
    ["DOUBLE", ""],
  ])("rejects invalid %s %s", (type, value) => {
    expect(
      normalizeTableDraftValue(
        value,
        type as TableValueType,
      ),
    ).toBeNull();
  });

  it("supports empty table rows", () => {
    const draft = createTableDraftV2();
    draft.rows = [];

    expect(buildTableDraftV2(draft)?.data)
      .toEqual([]);
  });

  it("rejects blank column names", () => {
    const draft = createTableDraftV2();
    draft.columns[0].name = " ";

    expect(buildTableDraftV2(draft)).toBeNull();
  });

  it("rejects duplicate column names", () => {
    const draft = createTableDraftV2();
    draft.columns[1].name = draft.columns[0].name;

    expect(buildTableDraftV2(draft)).toBeNull();
  });

  it("rejects mismatched cell counts", () => {
    const draft = createTableDraftV2();
    draft.rows[0].values.pop();

    expect(buildTableDraftV2(draft)).toBeNull();
  });

  it("rejects invalid typed cells", () => {
    const draft = createTableDraftV2();
    draft.rows[0].values[1] = "invalid";

    expect(buildTableDraftV2(draft)).toBeNull();
  });

  it("does not mutate the source draft", () => {
    const draft = createTableDraftV2();
    const before = JSON.stringify(draft);

    buildTableDraftV2(draft);

    expect(JSON.stringify(draft)).toBe(before);
  });

  it("does not construct persistent IDs", () => {
    const content = buildTableDraftV2(
      createTableDraftV2(),
    );

    expect(content).not.toHaveProperty("uniqueContentId");
    expect(content).not.toHaveProperty("menuId");
  });

  it("rejects excessive row counts", () => {
    const draft = createTableDraftV2();

    draft.rows = Array.from({
      length: MAX_TABLE_ROWS + 1,
    }, (_, i) => ({
      id: i + 1,
      values: ["A", "1", "true"],
    }));

    expect(buildTableDraftV2(draft)).toBeNull();
  });

  it("rejects excessive column counts", () => {
    const draft = createTableDraftV2();

    draft.columns = Array.from({
      length: MAX_TABLE_COLUMNS + 1,
    }, (_, i) => ({
      id: i + 1,
      name: String(i),
      type: "STRING",
    }));

    expect(buildTableDraftV2(draft)).toBeNull();
  });

  it("creates valid defaults for all types", () => {
    for (const type of [
      "STRING",
      "BOOLEAN",
      "INTEGER",
      "LONG",
      "DOUBLE",
    ] as const) {
      expect(
        normalizeTableDraftValue(
          defaultTableValue(type),
          type,
        ),
      ).not.toBeNull();
    }
  });
});