import {
  buildBackendChartUpdateRequestV2,
} from "../src/template/editor/adapters/buildBackendChartUpdateRequestV2";

import {
  buildChartDraftV2,
  createChartDraftV2,
  CHART_DRAFT_TYPES,
  type ChartDraft,
} from "../src/template/editor/adapters/buildChartDraftV2";

import {
  readChartDraftV2,
} from "../src/template/editor/adapters/readChartDraftV2";

const elementId = 20114;
const chartId = 91;

function fixture(
  chartType: ChartDraft["chartType"] = "BarChart",
) {
  const draft = createChartDraftV2(chartType);

  draft.title = "Original";
  draft.seriesLabel = "Production";

  const preview = buildChartDraftV2(draft);

  if (!preview) {
    throw new Error("Invalid test fixture");
  }

  const original = {
    ...preview,
    uniqueContentId: elementId,
    editable: true,
    updatePeriodInSeconds: 60,
    chart: {
      ...preview.chart,
      chartId,
      xAxisLabel: null,
      yAxisLabel: null,
      secondaryYAxisLabel: null,
      timeFormat: null,
    },
  };

  return { original, draft };
}

describe("Backend chart update request V2", () => {
  it.each(CHART_DRAFT_TYPES)(
    "prepares an update for %s",
    chartType => {
      const { original, draft } = fixture(chartType);

      draft.title = "Updated";
      draft.seriesLabel = "Energy";
      draft.showLegend = false;
      draft.points[0].y = "75.5";

      const result =
        buildBackendChartUpdateRequestV2({
          elementId,
          original,
          draft,
        });

      expect(result.ok).toBe(true);

      if (!result.ok) {
        throw new Error(result.reason);
      }

      expect(result.request.content).toMatchObject({
        abstractSiteContentType: "SiteContentChart",
        uniqueContentId: elementId,
        editable: true,
        updatePeriodInSeconds: 60,
        chart: {
          chartId,
          chartType,
          title: "Updated",
          showLegend: false,
          dataSeries: [{
            label: "Energy",
          }],
        },
      });

      const imported =
        readChartDraftV2(result.request.content);

      expect(imported?.points[0].y).toBe("75.5");
      expect(imported?.chartType).toBe(chartType);
    },
  );

  it("preserves existing metadata", () => {
    const { original, draft } = fixture();

    const extended = {
      ...original,
      customContentMetadata: "preserve",
      chart: {
        ...original.chart,
        customChartMetadata: "preserve",
        dataSeries: [{
          ...original.chart.dataSeries[0],
          customSeriesMetadata: "preserve",
        }],
      },
    };

    const result =
      buildBackendChartUpdateRequestV2({
        elementId,
        original: extended,
        draft,
      });

    expect(result).toMatchObject({
      ok: true,
      request: {
        content: {
          customContentMetadata: "preserve",
          chart: {
            chartId,
            customChartMetadata: "preserve",
            xAxisLabel: null,
            yAxisLabel: null,
            dataSeries: [{
              customSeriesMetadata: "preserve",
            }],
          },
        },
      },
    });
  });

  it("rejects read-only content", () => {
    const { original, draft } = fixture();

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original: {
          ...original,
          editable: false,
        },
        draft,
      }),
    ).toEqual({
      ok: false,
      reason: "notEditable",
    });
  });

  it.each([0, -1, 1.5, NaN, Infinity])(
    "rejects invalid element ID %s",
    invalidId => {
      expect(
        buildBackendChartUpdateRequestV2({
          ...fixture(),
          elementId: invalidId,
        }),
      ).toEqual({
        ok: false,
        reason: "invalidId",
      });
    },
  );

  it("rejects a mismatched content ID", () => {
    expect(
      buildBackendChartUpdateRequestV2({
        ...fixture(),
        elementId: 99999,
      }),
    ).toEqual({
      ok: false,
      reason: "invalidOriginal",
    });
  });

  it("rejects a missing chart ID", () => {
    const { original, draft } = fixture();

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original: {
          ...original,
          chart: {
            ...original.chart,
            chartId: undefined,
          },
        },
        draft,
      }),
    ).toEqual({
      ok: false,
      reason: "missingChartId",
    });
  });

  it("rejects a chart type change", () => {
    const { original } = fixture("BarChart");

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original,
        draft: createChartDraftV2("PieChart"),
      }),
    ).toEqual({
      ok: false,
      reason: "chartTypeChanged",
    });
  });

  it("rejects invalid edited values", () => {
    const { original, draft } = fixture();

    draft.points[0].y = "invalid";

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original,
        draft,
      }),
    ).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("rejects unsupported axis settings", () => {
    const { original, draft } = fixture();

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original: {
          ...original,
          chart: {
            ...original.chart,
            xAxisLabel: "Unsupported axis",
          },
        },
        draft,
      }),
    ).toEqual({
      ok: false,
      reason: "unsupportedChart",
    });
  });

  it("rejects multiple data series", () => {
    const { original, draft } = fixture();

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original: {
          ...original,
          chart: {
            ...original.chart,
            dataSeries: [
              ...original.chart.dataSeries,
              ...original.chart.dataSeries,
            ],
          },
        },
        draft,
      }),
    ).toEqual({
      ok: false,
      reason: "unsupportedChart",
    });
  });

  it("rejects unknown entry metadata", () => {
    const { original, draft } = fixture();

    const series = original.chart.dataSeries[0];

    expect(
      buildBackendChartUpdateRequestV2({
        elementId,
        original: {
          ...original,
          chart: {
            ...original.chart,
            dataSeries: [{
              ...series,
              entries: series.entries.map(entry => ({
                ...entry,
                entryId: 101,
              })),
            }],
          },
        },
        draft,
      }),
    ).toEqual({
      ok: false,
      reason: "unsupportedEntryMetadata",
    });
  });

  it("does not mutate the original or draft", () => {
    const { original, draft } = fixture();

    draft.title = "Updated";

    const beforeOriginal = JSON.stringify(original);
    const beforeDraft = JSON.stringify(draft);

    buildBackendChartUpdateRequestV2({
      elementId,
      original,
      draft,
    });

    expect(JSON.stringify(original))
      .toBe(beforeOriginal);

    expect(JSON.stringify(draft))
      .toBe(beforeDraft);
  });

  it("does not add local editor IDs to data entries", () => {
    const { original, draft } = fixture();

    const result =
      buildBackendChartUpdateRequestV2({
        elementId,
        original,
        draft,
      });

    expect(result.ok).toBe(true);

    if (!result.ok) {
      throw new Error(result.reason);
    }

    expect(
      result.request.content,
    ).not.toHaveProperty("chart.dataSeries.0.entries.0.id");

    expect(
      result.request.content,
    ).not.toHaveProperty("chart.points");
  });
});