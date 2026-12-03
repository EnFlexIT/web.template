import {
  mapBackendDisplayContentV2,
} from "./mapBackendDisplayContentV2";

export const CHART_DRAFT_TYPES = [
  "PieChart",
  "BarChart",
  "LineChart",
  "TimeSeriesChart",
  "ScatterPlot",
] as const;

export type ChartDraftType =
  typeof CHART_DRAFT_TYPES[number];

export type ChartDraftXType =
  "Category" | "Numeric" | "DateTime";

export interface ChartDraftPoint {
  id: number;
  x: string;
  y: string;
}

export interface ChartDraft {
  chartType: ChartDraftType;
  title: string;
  seriesLabel: string;
  showLegend: boolean;
  xType: ChartDraftXType;
  points: ChartDraftPoint[];
}

export const MAX_CHART_DRAFT_POINTS = 100;

export function parseChartDraftNumber(
  input: string,
): number | null {
  const normalized = input.trim().replace(",", ".");

  if (
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(
      normalized,
    )
  ) {
    return null;
  }

  const value = Number(normalized);

  if (
    !Number.isFinite(value) ||
    Math.abs(value) > Number.MAX_SAFE_INTEGER
  ) {
    return null;
  }

  const mantissa = normalized.split(/[eE]/)[0];

  if (value === 0 && /[1-9]/.test(mantissa)) {
    return null;
  }

  return value;
}

export function parseChartDraftDate(
  input: string,
): string | null {
  const raw = input.trim();

  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const utcTime =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/
      .test(raw);

  if (!dateOnly && !utcTime) return null;

  const normalized = dateOnly
    ? `${raw}T00:00:00.000Z`
    : raw.includes(".")
      ? raw
      : raw.replace(/Z$/, ".000Z");

  const timestamp = Date.parse(normalized);

  if (!Number.isFinite(timestamp)) return null;

  const iso = new Date(timestamp).toISOString();

  return iso === normalized ? iso : null;
}

export function createChartDraftV2(
  chartType: ChartDraftType,
): ChartDraft {
  const xType: ChartDraftXType =
    chartType === "TimeSeriesChart"
      ? "DateTime"
      : chartType === "ScatterPlot"
        ? "Numeric"
        : "Category";

  const xValues =
    xType === "DateTime"
      ? ["2026-01-01", "2026-02-01", "2026-03-01"]
      : xType === "Numeric"
        ? ["1", "2", "3"]
        : ["A", "B", "C"];

  return {
    chartType,
    title: "",
    seriesLabel: "",
    showLegend: true,
    xType,
    points: xValues.map((x, index) => ({
      id: index + 1,
      x,
      y: String((index + 1) * 10),
    })),
  };
}

export function buildChartDraftV2(draft: ChartDraft) {
  if (
    !CHART_DRAFT_TYPES.includes(draft.chartType) ||
    draft.points.length === 0 ||
    draft.points.length > MAX_CHART_DRAFT_POINTS
  ) {
    return null;
  }

  if (
    draft.chartType === "PieChart" &&
    draft.xType !== "Category"
  ) {
    return null;
  }

  if (
    draft.chartType === "ScatterPlot" &&
    draft.xType !== "Numeric"
  ) {
    return null;
  }

  if (
    draft.chartType === "TimeSeriesChart" &&
    draft.xType !== "DateTime"
  ) {
    return null;
  }

  if (
    (draft.chartType === "BarChart" ||
      draft.chartType === "LineChart") &&
    draft.xType !== "Category" &&
    draft.xType !== "Numeric"
  ) {
    return null;
  }

  const entries = [];

  for (const point of draft.points) {
    const y = parseChartDraftNumber(point.y);

    if (y === null) return null;

    if (draft.xType === "Category") {
      const category = point.x.trim();

      if (!category) return null;

      entries.push({
        xValueType: "Category",
        category,
        value: [y],
      });
    } else if (draft.xType === "Numeric") {
      const x = parseChartDraftNumber(point.x);

      if (x === null) return null;

      entries.push({
        xValueType: "Numeric",
        xValue: x,
        value: [y],
      });
    } else if (draft.xType === "DateTime") {
      const iso = parseChartDraftDate(point.x);

      if (iso === null) return null;

      entries.push({
        xValueType: "DateTime",
        isoDateTime: iso,
        value: [y],
      });
    } else {
      return null;
    }
  }

  // Local preview only. Not a backend create request.
  const content = {
    abstractSiteContentType: "SiteContentChart",
    chart: {
      chartType: draft.chartType,
      title: draft.title.trim(),
      showLegend: draft.showLegend,
      dataSeries: [{
        seriesType: "DataSeriesWithValues",
        label: draft.seriesLabel.trim(),
        secondaryYAxis: false,
        entries,
      }],
    },
  };

  const model = mapBackendDisplayContentV2(content);

  if (model.kind !== "pie" && model.kind !== "cartesian") {
    return null;
  }

  return content;
}