type RecordValue = Record<string, unknown>;

export interface BackendPiePointV2 {
  category: string;
  value: number;
}

export type BackendDisplayContentModelV2 =
  | {
      kind: "pie";
      title: string;
      seriesLabel: string;
      showLegend: boolean;
      data: BackendPiePointV2[];
    }
  | {
      kind: "cartesian";
      chartType: "BarChart" | "LineChart" | "TimeSeriesChart" | "ScatterPlot";
      title: string;
      showLegend: boolean;
      series: {
        label: string;
        data: { x: string | number | Date; y: number }[];
      }[];
    }
  | {
      kind: "table";
      headers: string[];
      dataTypes: string[];
      rows: string[][];
    }
  | {
      kind: "reference";
    }
  | {
      kind: "invalid";
    }
  | {
      kind: "unsupported";
    };

function isRecord(value: unknown): value is RecordValue {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every(item => typeof item === "string")
  );
}

function mapPie(
  chart: RecordValue,
): BackendDisplayContentModelV2 {
  if (
    typeof chart.title !== "string" ||
    typeof chart.showLegend !== "boolean" ||
    !Array.isArray(chart.dataSeries) ||
    chart.dataSeries.length !== 1
  ) {
    return { kind: "invalid" };
  }

  const series = chart.dataSeries[0];

  if (!isRecord(series)) {
    return { kind: "invalid" };
  }

  if (series.seriesType === "DataSeriesWithReference") {
    return { kind: "reference" };
  }

  if (
    series.seriesType !== "DataSeriesWithValues" ||
    typeof series.label !== "string" ||
    !Array.isArray(series.entries) ||
    series.entries.length === 0
  ) {
    return { kind: "invalid" };
  }

  const data: BackendPiePointV2[] = [];
  const categories = new Set<string>();

  for (const entry of series.entries) {
    if (
      !isRecord(entry) ||
      entry.xValueType !== "Category" ||
      typeof entry.category !== "string" ||
      entry.category.trim().length === 0 ||
      categories.has(entry.category) ||
      !Array.isArray(entry.value) ||
      entry.value.length !== 1 ||
      typeof entry.value[0] !== "number" ||
      !Number.isFinite(entry.value[0]) ||
      entry.value[0] < 0
    ) {
      return { kind: "invalid" };
    }

    categories.add(entry.category);

    data.push({
      category: entry.category,
      value: entry.value[0],
    });
  }

  const total = data.reduce(
    (sum, point) => sum + point.value,
    0,
  );

  if (!Number.isFinite(total) || total <= 0) {
    return { kind: "invalid" };
  }

  return {
    kind: "pie",
    title: chart.title,
    seriesLabel: series.label,
    showLegend: chart.showLegend,
    data,
  };
}

function mapCartesian(
  chart: RecordValue,
  chartType: "BarChart" | "LineChart" | "TimeSeriesChart" | "ScatterPlot",
): BackendDisplayContentModelV2 {
  if (
    typeof chart.title !== "string" ||
    typeof chart.showLegend !== "boolean" ||
    !Array.isArray(chart.dataSeries) ||
    chart.dataSeries.length === 0
  ) {
    return { kind: "invalid" };
  }

  if (
    chart.dataSeries.some(
      item =>
        isRecord(item) &&
        item.seriesType === "DataSeriesWithReference",
    )
  ) {
    return { kind: "reference" };
  }

  if (
    chartType === "BarChart" &&
    chart.dataSeries.length !== 1
  ) {
    return { kind: "unsupported" };
  }

  const series: {
    label: string;
    data: { x: string | number | Date; y: number }[];
  }[] = [];

  let commonXType: string | undefined;

  for (const item of chart.dataSeries) {
    if (
      !isRecord(item) ||
      item.seriesType !== "DataSeriesWithValues" ||
      typeof item.label !== "string" ||
      !Array.isArray(item.entries) ||
      item.entries.length === 0
    ) {
      return { kind: "invalid" };
    }

    if (item.secondaryYAxis === true) {
      return { kind: "unsupported" };
    }

    const data: {
      x: string | number | Date;
      y: number;
    }[] = [];

    for (const entry of item.entries) {
      if (
        !isRecord(entry) ||
        !Array.isArray(entry.value) ||
        entry.value.length !== 1 ||
        typeof entry.value[0] !== "number" ||
        !Number.isFinite(entry.value[0]) ||
        typeof entry.xValueType !== "string"
      ) {
        return { kind: "invalid" };
      }

      if (
        commonXType !== undefined &&
        commonXType !== entry.xValueType
      ) {
        return { kind: "invalid" };
      }

      commonXType = entry.xValueType;

      if (
        chartType === "ScatterPlot" &&
        entry.xValueType !== "Numeric"
      ) {
        return { kind: "invalid" };
      }

      let x: string | number | Date;

      if (chartType === "TimeSeriesChart") {
        if (
          entry.xValueType !== "DateTime" ||
          typeof entry.isoDateTime !== "string"
        ) {
          return { kind: "invalid" };
        }

        const timestamp = Date.parse(entry.isoDateTime);

        if (!Number.isFinite(timestamp)) {
          return { kind: "invalid" };
        }

        x = new Date(timestamp);
      } else if (
        entry.xValueType === "Category" &&
        typeof entry.category === "string" &&
        entry.category.trim() !== ""
      ) {
        x = entry.category;
      } else if (
        entry.xValueType === "Numeric" &&
        typeof entry.xValue === "number" &&
        Number.isFinite(entry.xValue)
      ) {
        x = entry.xValue;
      } else {
        return { kind: "invalid" };
      }

      data.push({ x, y: entry.value[0] });
    }

    if (chartType === "TimeSeriesChart") {
      data.sort(
        (a, b) =>
          (a.x as Date).getTime() -
          (b.x as Date).getTime(),
      );
    }

    series.push({
      label: item.label,
      data,
    });
  }

  return {
    kind: "cartesian",
    chartType,
    title: chart.title,
    showLegend: chart.showLegend,
    series,
  };
}

function mapTable(
  content: RecordValue,
): BackendDisplayContentModelV2 {
  if (
    !isStringArray(content.header) ||
    content.header.length === 0 ||
    !isStringArray(content.dataType) ||
    content.dataType.length !== content.header.length ||
    !Array.isArray(content.data)
  ) {
    return { kind: "invalid" };
  }

  const headers = [...content.header];
  const rows: string[][] = [];

  for (const row of content.data) {
    if (
      !isStringArray(row) ||
      row.length !== headers.length
    ) {
      return { kind: "invalid" };
    }

    rows.push([...row]);
  }

  return {
    kind: "table",
    headers,
    dataTypes: [...content.dataType],
    rows,
  };
}

export function mapBackendDisplayContentV2(
  content: unknown,
): BackendDisplayContentModelV2 {
  if (!isRecord(content)) {
    return { kind: "invalid" };
  }

  switch (content.abstractSiteContentType) {
    case "SiteContentChart": {
      if (!isRecord(content.chart)) {
        return { kind: "invalid" };
      }

      const chart = content.chart;

      if (
        chart.chartType !== undefined &&
        chart.ChartType !== undefined &&
        chart.chartType !== chart.ChartType
      ) {
        return { kind: "invalid" };
      }

      const type = chart.chartType ?? chart.ChartType;

      if (type === "PieChart") {
        return mapPie(chart);
      }

      if (
        type === "BarChart" ||
        type === "LineChart" ||
        type === "TimeSeriesChart" || type === "ScatterPlot"
      ) {
        return mapCartesian(chart, type);
      }

      return { kind: "unsupported" };
    }

    case "SiteContentTableWithValues":
      return mapTable(content);

    case "SiteContentTableWithReference":
      return { kind: "reference" };

    default:
      return { kind: "unsupported" };
  }
}

export function formatBackendTableCellV2(
  value: string,
  dataType: string,
  language: string,
): string {
  const german = language.toLowerCase().startsWith("de");
  const locale = german ? "de-DE" : "en-GB";

  if (dataType === "BOOLEAN") {
    const normalized = value.trim().toLowerCase();

    if (normalized === "true") {
      return german ? "Ja" : "Yes";
    }

    if (normalized === "false") {
      return german ? "Nein" : "No";
    }

    return value;
  }

  if (
    dataType === "DOUBLE" ||
    dataType === "FLOAT" ||
    dataType === "INTEGER" ||
    dataType === "LONG"
  ) {
    const normalized = value.trim();

    if (
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(
        normalized,
      )
    ) {
      return value;
    }

    const number = Number(normalized);

    if (
      !Number.isFinite(number) ||
      Math.abs(number) > Number.MAX_SAFE_INTEGER ||
      (number === 0 && /[1-9]/.test(normalized))
    ) {
      return value;
    }

    if (
      (dataType === "INTEGER" || dataType === "LONG") &&
      !Number.isSafeInteger(number)
    ) {
      return value;
    }

    const formatted = new Intl.NumberFormat(locale, {
      maximumSignificantDigits: 21,
    }).format(number);

    // Keep the original value if formatting would lose precision.
    const canonical = normalized.replace(/^\+/, "");
    const decimal = canonical.match(/^(-?)(\d+)(?:\.(\d+))?$/);

    if (decimal) {
      const expected =
        decimal[1] +
        decimal[2].replace(/^0+(?=\d)/, "") +
        (decimal[3]
          ? "." + decimal[3].replace(/0+$/, "")
          : "");

      const restored = german
        ? formatted.replace(/\./g, "").replace(",", ".")
        : formatted.replace(/,/g, "");

      if (
        expected.replace(/\.$/, "") !== restored &&
        number !== 0
      ) {
        return value;
      }
    }

    return formatted;
  }

  return value;
}
