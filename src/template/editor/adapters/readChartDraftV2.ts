import {
  buildChartDraftV2,
  parseChartDraftDate,
  CHART_DRAFT_TYPES,
  MAX_CHART_DRAFT_POINTS,
  type ChartDraft,
  type ChartDraftType,
  type ChartDraftXType,
  type ChartDraftPoint,
} from "./buildChartDraftV2";

import {
  mapBackendDisplayContentV2,
} from "./mapBackendDisplayContentV2";

type RecordValue = Record<string, unknown>;

function isRecord(
  value: unknown,
): value is RecordValue {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isChartType(
  value: unknown,
): value is ChartDraftType {
  return CHART_DRAFT_TYPES.some(
    type => type === value,
  );
}

function isXType(
  value: unknown,
): value is ChartDraftXType {
  return (
    value === "Category" ||
    value === "Numeric" ||
    value === "DateTime"
  );
}

function readDateTime(value: string): string | null {
  const utc = parseChartDraftDate(value);

  if (utc !== null) return utc;

  // Support explicit timezone offsets from backend data.
  // Never interpret a timestamp in the browser's local zone.
  const match = value.match(
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?)([+-])(\d{2}):(\d{2})$/,
  );

  if (!match) return null;

  if (parseChartDraftDate(`${match[1]}Z`) === null) {
    return null;
  }

  if (
    Number(match[3]) > 23 ||
    Number(match[4]) > 59
  ) {
    return null;
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) return null;

  return parseChartDraftDate(
    new Date(timestamp).toISOString(),
  );
}

export function readChartDraftV2(
  content: unknown,
): ChartDraft | null {
  if (
    !isRecord(content) ||
    content.abstractSiteContentType !== "SiteContentChart" ||
    !isRecord(content.chart)
  ) {
    return null;
  }

  const chart = content.chart;

  if (
    chart.chartType !== undefined &&
    chart.ChartType !== undefined &&
    chart.chartType !== chart.ChartType
  ) {
    return null;
  }

  const chartType =
    chart.chartType ?? chart.ChartType;

  if (
    !isChartType(chartType) ||
    typeof chart.title !== "string" ||
    typeof chart.showLegend !== "boolean" ||
    !Array.isArray(chart.dataSeries) ||
    chart.dataSeries.length !== 1
  ) {
    return null;
  }

  const series = chart.dataSeries[0];

  if (
    !isRecord(series) ||
    series.seriesType !== "DataSeriesWithValues" ||
    typeof series.label !== "string" ||
    (
      series.secondaryYAxis !== undefined &&
      series.secondaryYAxis !== false
    ) ||
    !Array.isArray(series.entries) ||
    series.entries.length === 0 ||
    series.entries.length > MAX_CHART_DRAFT_POINTS
  ) {
    return null;
  }

  // The current editor has no axis-label or time-format controls.
  // Do not import settings that would silently disappear.
  for (const key of [
    "xAxisLabel",
    "yAxisLabel",
    "secondaryYAxisLabel",
    "timeFormat",
  ]) {
    if (
      chart[key] !== undefined &&
      chart[key] !== null &&
      chart[key] !== ""
    ) {
      return null;
    }
  }

  const display = mapBackendDisplayContentV2(content);

  if (
    display.kind !== "pie" &&
    display.kind !== "cartesian"
  ) {
    return null;
  }

  let xType: ChartDraftXType | undefined;

  const points: ChartDraftPoint[] = [];

  for (const entry of series.entries) {
    if (
      !isRecord(entry) ||
      !isXType(entry.xValueType) ||
      !Array.isArray(entry.value) ||
      entry.value.length !== 1 ||
      typeof entry.value[0] !== "number" ||
      !Number.isFinite(entry.value[0])
    ) {
      return null;
    }

    if (
      xType !== undefined &&
      xType !== entry.xValueType
    ) {
      return null;
    }

    xType = entry.xValueType;

    let x: string;

    if (xType === "Category") {
      if (
        typeof entry.category !== "string" ||
        entry.category.trim() === "" ||
        entry.category !== entry.category.trim()
      ) {
        return null;
      }

      x = entry.category;
    } else if (xType === "Numeric") {
      if (
        typeof entry.xValue !== "number" ||
        !Number.isFinite(entry.xValue)
      ) {
        return null;
      }

      x = String(entry.xValue);
    } else {
      if (typeof entry.isoDateTime !== "string") {
        return null;
      }

      const iso = readDateTime(entry.isoDateTime);

      if (iso === null) return null;

      x = iso;
    }

    points.push({
      id: points.length + 1,
      x,
      y: String(entry.value[0]),
    });
  }

  if (xType === undefined) return null;

  if (
    chart.title !== chart.title.trim() ||
    series.label !== series.label.trim() ||
    chart.title.length > 200 ||
    series.label.length > 200 ||
    points.some(point => point.x.length > 200)
  ) {
    return null;
  }

  const draft: ChartDraft = {
    chartType,
    title: chart.title,
    seriesLabel: series.label,
    showLegend: chart.showLegend,
    xType,
    points,
  };

  // Reuse the same validation as the existing editor.
  if (buildChartDraftV2(draft) === null) {
    return null;
  }

  return draft;
}