import {
  buildChartDraftV2,
  createChartDraftV2,
  CHART_DRAFT_TYPES,
  MAX_CHART_DRAFT_POINTS,
  type ChartDraftType,
} from "../src/template/editor/adapters/buildChartDraftV2";

import {
  readChartDraftV2,
} from "../src/template/editor/adapters/readChartDraftV2";

function fixture(
  chartType: ChartDraftType = "BarChart",
) {
  const draft = createChartDraftV2(chartType);

  draft.title = "Existing chart";
  draft.seriesLabel = "Production";
  draft.showLegend = false;

  const content = buildChartDraftV2(draft);

  if (!content) {
    throw new Error("Invalid test fixture");
  }

  return {
    ...content,
    uniqueContentId: 20120,
    editable: true,
    updatePeriodInSeconds: 0,
    chart: {
      ...content.chart,
      chartId: 10,
    },
  };
}

describe("Existing chart import V2", () => {
  it.each(CHART_DRAFT_TYPES)(
    "imports and rebuilds %s",
    type => {
      const source = fixture(type);
      const draft = readChartDraftV2(source);

      expect(draft).not.toBeNull();

      expect(draft?.chartType).toBe(type);
      expect(draft?.title).toBe("Existing chart");
      expect(draft?.seriesLabel).toBe("Production");
      expect(draft?.showLegend).toBe(false);

      expect(buildChartDraftV2(draft!))
        .toEqual(buildChartDraftV2({
          ...createChartDraftV2(type),
          title: "Existing chart",
          seriesLabel: "Production",
          showLegend: false,
        }));
    },
  );

  it("preserves existing categories and values", () => {
    const source = fixture();

    source.chart.dataSeries[0].entries = [
      {
        xValueType: "Category",
        category: "January",
        value: [1250.5],
      },
      {
        xValueType: "Category",
        category: "February",
        value: [1420],
      },
    ];

    expect(readChartDraftV2(source)?.points)
      .toEqual([
        { id: 1, x: "January", y: "1250.5" },
        { id: 2, x: "February", y: "1420" },
      ]);
  });

  it("preserves numeric line coordinates", () => {
    const source = fixture("LineChart");

    source.chart.dataSeries[0].entries = [
      {
        xValueType: "Numeric",
        xValue: 12.5,
        value: [-7.2],
      },
    ];

    const draft = readChartDraftV2(source);

    expect(draft?.xType).toBe("Numeric");
    expect(draft?.points).toEqual([
      { id: 1, x: "12.5", y: "-7.2" },
    ]);
  });

  it("normalizes explicit timezone offsets", () => {
    const source = fixture("TimeSeriesChart");

    source.chart.dataSeries[0].entries = [{
      xValueType: "DateTime",
      isoDateTime: "2026-12-02T08:00:00+01:00",
      value: [2.5],
    }];

    expect(readChartDraftV2(source)?.points)
      .toEqual([{
        id: 1,
        x: "2026-12-02T07:00:00.000Z",
        y: "2.5",
      }]);
  });

  it("rejects multiple data series without truncation", () => {
    const source = fixture("LineChart");

    source.chart.dataSeries.push({
      ...source.chart.dataSeries[0],
      label: "Second series",
    });

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects reference-based series", () => {
    const source = fixture();

    source.chart.dataSeries[0].seriesType =
      "DataSeriesWithReference";

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects secondary axes", () => {
    const source = fixture("LineChart");

    source.chart.dataSeries[0].secondaryYAxis = true;

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects unsupported axis metadata", () => {
    const source = fixture();

    expect(readChartDraftV2({
      ...source,
      chart: {
        ...source.chart,
        xAxisLabel: "Time",
      },
    })).toBeNull();
  });

  it("accepts nullable optional chart metadata", () => {
    const source = fixture();

    expect(readChartDraftV2({
      ...source,
      chart: {
        ...source.chart,
        xAxisLabel: null,
        yAxisLabel: null,
        timeFormat: null,
      },
    })).not.toBeNull();
  });

  it("rejects empty point lists", () => {
    const source = fixture();

    source.chart.dataSeries[0].entries = [];

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects excessive point counts", () => {
    const source = fixture();

    source.chart.dataSeries[0].entries =
      Array.from({
        length: MAX_CHART_DRAFT_POINTS + 1,
      }, (_, i) => ({
        xValueType: "Category",
        category: String(i),
        value: [1],
      }));

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects mixed x-value types", () => {
    const source = fixture();

    source.chart.dataSeries[0].entries = [
      {
        xValueType: "Category",
        category: "A",
        value: [1],
      },
      {
        xValueType: "Numeric",
        xValue: 2,
        value: [3],
      },
    ];

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects invalid calendar dates with offsets", () => {
    const source = fixture("TimeSeriesChart");

    source.chart.dataSeries[0].entries = [{
      xValueType: "DateTime",
      isoDateTime: "2026-02-30T08:00:00+01:00",
      value: [1],
    }];

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects timezone-less timestamps", () => {
    const source = fixture("TimeSeriesChart");

    source.chart.dataSeries[0].entries = [{
      xValueType: "DateTime",
      isoDateTime: "2026-12-02T08:00:00",
      value: [1],
    }];

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects multi-valued chart entries", () => {
    const source = fixture();

    source.chart.dataSeries[0].entries[0].value =
      [1, 2];

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects numbers outside editor limits", () => {
    const source = fixture();

    source.chart.dataSeries[0].entries[0].value =
      [Number.MAX_SAFE_INTEGER + 1];

    expect(readChartDraftV2(source)).toBeNull();
  });

  it("rejects conflicting chart discriminators", () => {
    const source = fixture();

    expect(readChartDraftV2({
      ...source,
      chart: {
        ...source.chart,
        ChartType: "PieChart",
      },
    })).toBeNull();
  });

  it("does not mutate source content", () => {
    const source = fixture();
    const before = JSON.stringify(source);

    const draft = readChartDraftV2(source);

    expect(draft).not.toBeNull();

    draft!.points[0].y = "999";

    expect(JSON.stringify(source)).toBe(before);
  });

  it("does not expose persistent backend IDs in the draft", () => {
    const draft = readChartDraftV2(fixture());

    expect(draft).not.toBeNull();
    expect(draft).not.toHaveProperty("uniqueContentId");
    expect(draft).not.toHaveProperty("chartId");

    expect(draft?.points[0].id).toBe(1);
  });

  it.each([null, undefined, {}, [], "chart"])(
    "rejects invalid input %p",
    source => {
      expect(readChartDraftV2(source)).toBeNull();
    },
  );
});