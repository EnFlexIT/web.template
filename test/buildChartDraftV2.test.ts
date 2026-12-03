import {
  buildChartDraftV2,
  createChartDraftV2,
  parseChartDraftNumber,
  parseChartDraftDate,
  CHART_DRAFT_TYPES,
  MAX_CHART_DRAFT_POINTS,
} from "../src/template/editor/adapters/buildChartDraftV2";

import {
  mapBackendDisplayContentV2,
} from "../src/template/editor/adapters/mapBackendDisplayContentV2";

describe("Chart draft V2", () => {
  it.each(CHART_DRAFT_TYPES)(
    "builds a renderable %s",
    type => {
      const draft = createChartDraftV2(type);
      const content = buildChartDraftV2(draft);

      expect(content).not.toBeNull();

      expect(
        mapBackendDisplayContentV2(content).kind,
      ).toBe(type === "PieChart" ? "pie" : "cartesian");
    },
  );

  it.each([
    ["12.5", 12.5],
    ["12,5", 12.5],
    ["-10", -10],
    ["0", 0],
    ["1e2", 100],
    ["0e10", 0],
  ])("parses %s", (input, expected) => {
    expect(parseChartDraftNumber(input)).toBe(expected);
  });

  it.each([
    "",
    " ",
    "NaN",
    "Infinity",
    "0x12",
    "1,2.3",
    "9007199254740993",
    "1e-999",
  ])("rejects invalid number %s", input => {
    expect(parseChartDraftNumber(input)).toBeNull();
  });

  it("supports strict date-only input", () => {
    expect(parseChartDraftDate("2026-12-03"))
      .toBe("2026-12-03T00:00:00.000Z");
  });

  it("supports UTC timestamps", () => {
    expect(
      parseChartDraftDate("2026-12-03T12:30:00Z"),
    ).toBe("2026-12-03T12:30:00.000Z");
  });

  it.each([
    "2026-02-30",
    "2026-13-01",
    "2026-01-01T25:00:00Z",
    "03.12.2026",
    "invalid",
  ])("rejects invalid date %s", input => {
    expect(parseChartDraftDate(input)).toBeNull();
  });

  it("rejects negative pie values", () => {
    const draft = createChartDraftV2("PieChart");
    draft.points[0].y = "-1";

    expect(buildChartDraftV2(draft)).toBeNull();
  });

  it("rejects duplicate pie categories", () => {
    const draft = createChartDraftV2("PieChart");
    draft.points[1].x = draft.points[0].x;

    expect(buildChartDraftV2(draft)).toBeNull();
  });

  it("rejects an empty chart", () => {
    const draft = createChartDraftV2("LineChart");
    draft.points = [];

    expect(buildChartDraftV2(draft)).toBeNull();
  });

  it("rejects excessive point counts", () => {
    const draft = createChartDraftV2("LineChart");

    draft.points = Array.from({
      length: MAX_CHART_DRAFT_POINTS + 1,
    }, (_, i) => ({
      id: i,
      x: String(i),
      y: "10",
    }));

    expect(buildChartDraftV2(draft)).toBeNull();
  });

  it("rejects incompatible scatter categories", () => {
    const draft = createChartDraftV2("ScatterPlot");
    draft.xType = "Category";

    expect(buildChartDraftV2(draft)).toBeNull();
  });

  it("supports numeric line coordinates", () => {
    const draft = createChartDraftV2("LineChart");
    draft.xType = "Numeric";
    draft.points = [{ id: 1, x: "2", y: "-5" }];

    const model = mapBackendDisplayContentV2(
      buildChartDraftV2(draft),
    );

    expect(model.kind).toBe("cartesian");

    if (model.kind === "cartesian") {
      expect(model.series[0].data)
        .toEqual([{ x: 2, y: -5 }]);
    }
  });

  it("preserves input and legend configuration", () => {
    const draft = createChartDraftV2("BarChart");

    draft.title = "Energy";
    draft.seriesLabel = "Solar";
    draft.showLegend = false;

    const before = JSON.stringify(draft);
    const content = buildChartDraftV2(draft);

    expect(JSON.stringify(draft)).toBe(before);
    expect(content?.chart.title).toBe("Energy");
    expect(content?.chart.showLegend).toBe(false);
    expect(content?.chart.dataSeries[0].label).toBe("Solar");
  });

  it("does not construct persistent backend IDs", () => {
    const content = buildChartDraftV2(
      createChartDraftV2("PieChart"),
    );

    expect(content).not.toHaveProperty("uniqueContentId");
    expect(content?.chart).not.toHaveProperty("chartId");
  });
});