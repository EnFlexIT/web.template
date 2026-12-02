import {
  mapBackendDisplayContentV2,
  formatBackendTableCellV2,
} from "../src/template/editor/adapters/mapBackendDisplayContentV2";

function createPie(values: number[] = [78.4]) {
  return {
    abstractSiteContentType: "SiteContentChart",
    uniqueContentId: 104,
    editable: false,
    updatePeriodInSeconds: 0,
    chart: {
      chartType: "PieChart",
      title: "Strommix deutschland",
      showLegend: false,
      dataSeries: [
        {
          seriesType: "DataSeriesWithValues",
          label: "Strommix Deutschland 2024",
          secondaryYAxis: false,
          entries: [
            {
              xValueType: "Category",
              category: "Erdgas",
              value: values,
            },
            {
              xValueType: "Category",
              category: "Erneuerbare",
              value: [284],
            },
          ],
        },
      ],
    },
  };
}

describe("Backend display content V2", () => {
  it("maps pie values from the backend array", () => {
    const result = mapBackendDisplayContentV2(createPie());

    expect(result.kind).toBe("pie");

    if (result.kind === "pie") {
      expect(result.data).toEqual([
        { category: "Erdgas", value: 78.4 },
        { category: "Erneuerbare", value: 284 },
      ]);
    }
  });

  it("preserves the original content", () => {
    const input = createPie();
    const before = JSON.stringify(input);

    mapBackendDisplayContentV2(input);

    expect(JSON.stringify(input)).toBe(before);
  });

  it("rejects ambiguous value arrays", () => {
    expect(
      mapBackendDisplayContentV2(createPie([10, 20])),
    ).toEqual({ kind: "invalid" });
  });

  it.each([-1, NaN, Infinity])(
    "rejects invalid pie value %s",
    value => {
      expect(
        mapBackendDisplayContentV2(createPie([value])),
      ).toEqual({ kind: "invalid" });
    },
  );

  it("accepts the OpenAPI discriminator spelling", () => {
    const input = createPie();
    const { chartType, ...chart } = input.chart;

    expect(
      mapBackendDisplayContentV2({
        ...input,
        chart: { ...chart, ChartType: chartType },
      }).kind,
    ).toBe("pie");
  });

  it("rejects conflicting discriminator fields", () => {
    const input = createPie();

    expect(
      mapBackendDisplayContentV2({
        ...input,
        chart: {
          ...input.chart,
          ChartType: "BarChart",
        },
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("maps table headers and direct values", () => {
    expect(
      mapBackendDisplayContentV2({
        abstractSiteContentType: "SiteContentTableWithValues",
        header: ["Monat", "Erzeugung", "Aktiv"],
        dataType: ["STRING", "DOUBLE", "BOOLEAN"],
        data: [["Januar", "1250.5", "true"]],
      }),
    ).toEqual({
      kind: "table",
      headers: ["Monat", "Erzeugung", "Aktiv"],
      dataTypes: ["STRING", "DOUBLE", "BOOLEAN"],
      rows: [["Januar", "1250.5", "true"]],
    });
  });

  it("rejects inconsistent table rows", () => {
    expect(
      mapBackendDisplayContentV2({
        abstractSiteContentType: "SiteContentTableWithValues",
        header: ["A", "B"],
        dataType: ["STRING", "STRING"],
        data: [["A"]],
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("does not execute data references", () => {
    expect(
      mapBackendDisplayContentV2({
        abstractSiteContentType:
          "SiteContentTableWithReference",
        reference: "Some Sql script fetching the actual data",
      }),
    ).toEqual({ kind: "reference" });
  });

  it("keeps unknown content unsupported", () => {
    expect(
      mapBackendDisplayContentV2({
        abstractSiteContentType: "UnknownContent",
      }),
    ).toEqual({ kind: "unsupported" });
  });
});

describe("Cartesian backend charts", () => {
  function chartContent(
    chartType: string,
    entries: unknown[],
    secondaryYAxis = false,
  ) {
    return {
      abstractSiteContentType: "SiteContentChart",
      chart: {
        chartType,
        title: "Demo",
        showLegend: true,
        dataSeries: [{
          seriesType: "DataSeriesWithValues",
          label: "Energy",
          secondaryYAxis,
          entries,
        }],
      },
    };
  }

  it("maps categorical bar values", () => {
    const result = mapBackendDisplayContentV2(
      chartContent("BarChart", [
        { xValueType: "Category", category: "Jan", value: [12] },
      ]),
    );

    expect(result.kind).toBe("cartesian");

    if (result.kind === "cartesian") {
      expect(result.series[0].data).toEqual([
        { x: "Jan", y: 12 },
      ]);
    }
  });

  it("maps numeric line values including negative values", () => {
    const result = mapBackendDisplayContentV2(
      chartContent("LineChart", [
        { xValueType: "Numeric", xValue: 2, value: [-3] },
      ]),
    );

    expect(result.kind).toBe("cartesian");

    if (result.kind === "cartesian") {
      expect(result.series[0].data).toEqual([
        { x: 2, y: -3 },
      ]);
    }
  });

  it("maps and sorts time-series points", () => {
    const result = mapBackendDisplayContentV2(
      chartContent("TimeSeriesChart", [
        {
          xValueType: "DateTime",
          isoDateTime: "2026-12-02T12:00:00Z",
          value: [20],
        },
        {
          xValueType: "DateTime",
          isoDateTime: "2026-12-02T08:00:00Z",
          value: [10],
        },
      ]),
    );

    expect(result.kind).toBe("cartesian");

    if (result.kind === "cartesian") {
      expect(result.series[0].data.map(point => point.y))
        .toEqual([10, 20]);

      expect(result.series[0].data[0].x)
        .toEqual(new Date("2026-12-02T08:00:00Z"));
    }
  });

  it("rejects invalid dates", () => {
    expect(
      mapBackendDisplayContentV2(
        chartContent("TimeSeriesChart", [
          {
            xValueType: "DateTime",
            isoDateTime: "invalid",
            value: [10],
          },
        ]),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("rejects ambiguous numeric arrays", () => {
    expect(
      mapBackendDisplayContentV2(
        chartContent("LineChart", [
          { xValueType: "Numeric", xValue: 1, value: [1, 2] },
        ]),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("does not silently render a secondary axis as primary", () => {
    expect(
      mapBackendDisplayContentV2(
        chartContent("LineChart", [
          { xValueType: "Numeric", xValue: 1, value: [10] },
        ], true),
      ),
    ).toEqual({ kind: "unsupported" });
  });

  it("preserves multiple line series", () => {
    const input = chartContent("LineChart", [
      { xValueType: "Numeric", xValue: 1, value: [10] },
    ]);

    input.chart.dataSeries.push({
      ...input.chart.dataSeries[0],
      label: "Consumption",
      entries: [
        { xValueType: "Numeric", xValue: 1, value: [20] },
      ],
    });

    const result = mapBackendDisplayContentV2(input);

    expect(result.kind).toBe("cartesian");

    if (result.kind === "cartesian") {
      expect(result.series).toHaveLength(2);
      expect(result.series[1].data[0].y).toBe(20);
    }
  });
});

describe("ScatterPlot backend content", () => {
  function scatter(entries: unknown[]) {
    return {
      abstractSiteContentType: "SiteContentChart",
      chart: {
        chartType: "ScatterPlot",
        title: "Temperature",
        showLegend: true,
        dataSeries: [{
          seriesType: "DataSeriesWithValues",
          label: "Energy",
          entries,
        }],
      },
    };
  }

  it("maps numeric scatter points", () => {
    const result = mapBackendDisplayContentV2(
      scatter([
        {
          xValueType: "Numeric",
          xValue: 0,
          value: [28],
        },
        {
          xValueType: "Numeric",
          xValue: 22,
          value: [8],
        },
      ]),
    );

    expect(result.kind).toBe("cartesian");

    if (result.kind === "cartesian") {
      expect(result.chartType).toBe("ScatterPlot");
      expect(result.series[0].data).toEqual([
        { x: 0, y: 28 },
        { x: 22, y: 8 },
      ]);
    }
  });

  it("rejects categorical scatter points", () => {
    expect(
      mapBackendDisplayContentV2(
        scatter([
          {
            xValueType: "Category",
            category: "Jan",
            value: [10],
          },
        ]),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("rejects non-finite scatter coordinates", () => {
    expect(
      mapBackendDisplayContentV2(
        scatter([
          {
            xValueType: "Numeric",
            xValue: Infinity,
            value: [10],
          },
        ]),
      ),
    ).toEqual({ kind: "invalid" });
  });
});

describe("Backend table formatting V2", () => {
  it.each([
    ["1250.5", "DOUBLE", "de", "1.250,5"],
    ["1250.5", "DOUBLE", "en", "1,250.5"],
    ["true", "BOOLEAN", "de", "Ja"],
    ["false", "BOOLEAN", "de", "Nein"],
    ["true", "BOOLEAN", "en", "Yes"],
    ["false", "BOOLEAN", "en", "No"],
    ["00123", "STRING", "de", "00123"],
    ["unknown", "BOOLEAN", "en", "unknown"],
    ["", "DOUBLE", "de", ""],
    ["NaN", "DOUBLE", "de", "NaN"],
    ["9007199254740993", "LONG", "en", "9007199254740993"],
    ["0.1234567890123456789", "DOUBLE", "en", "0.1234567890123456789"],
  ])(
    "formats %s (%s, %s)",
    (value, type, language, expected) => {
      expect(
        formatBackendTableCellV2(value, type, language),
      ).toBe(expected);
    },
  );
});

describe("Backend image content V2", () => {
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

  function imageContent(
    mimeType: unknown = "image/png",
    dataInB64: unknown = png,
  ) {
    return {
      abstractSiteContentType: "SiteContentImage",
      uniqueContentId: 20102,
      editable: false,
      updatePeriodInSeconds: 0,
      mimeType,
      dataInB64,
    };
  }

  it("maps a direct PNG image", () => {
    expect(
      mapBackendDisplayContentV2(imageContent()),
    ).toEqual({
      kind: "image",
      mimeType: "image/png",
      dataInB64: png,
    });
  });

  it.each([
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
  ])("accepts supported image MIME type %s", mime => {
    expect(
      mapBackendDisplayContentV2(
        imageContent(mime),
      ).kind,
    ).toBe("image");
  });

  it.each([
    "text/html",
    "image/svg+xml",
    "application/javascript",
  ])("rejects unsupported MIME type %s", mime => {
    expect(
      mapBackendDisplayContentV2(
        imageContent(mime),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it.each([
    "",
    "!!!",
    "https://example.com/image.png",
    "data:image/png;base64,AAAA",
    "abc",
    null,
  ])("rejects malformed image data %s", data => {
    expect(
      mapBackendDisplayContentV2(
        imageContent("image/png", data),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("normalizes whitespace without modifying input", () => {
    const input = imageContent(
      "IMAGE/PNG",
      png.slice(0, 20) + "\n" + png.slice(20),
    );

    const before = JSON.stringify(input);

    expect(
      mapBackendDisplayContentV2(input),
    ).toEqual({
      kind: "image",
      mimeType: "image/png",
      dataInB64: png,
    });

    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("Backend properties content V2", () => {
  function propertiesContent(entries: unknown) {
    return {
      abstractSiteContentType: "SiteContentProperties",
      uniqueContentId: 99002,
      editable: false,
      updatePeriodInSeconds: 0,
      propertyEntries: entries,
    };
  }

  it.each([
    ["STRING", "Agent.Workbench"],
    ["DOUBLE", "1250.5"],
    ["INTEGER", "12"],
    ["LONG", "9007199254740993"],
    ["BOOLEAN", "true"],
  ])("maps property type %s", (valueType, value) => {
    const entry = {
      key: "Example",
      value,
      valueType,
    };

    expect(
      mapBackendDisplayContentV2(
        propertiesContent([entry]),
      ),
    ).toEqual({
      kind: "properties",
      entries: [entry],
    });
  });

  it("supports empty properties", () => {
    expect(
      mapBackendDisplayContentV2(
        propertiesContent([]),
      ),
    ).toEqual({
      kind: "properties",
      entries: [],
    });
  });

  it.each([
    null,
    {},
    [null],
    [{ key: "A", value: 42, valueType: "INTEGER" }],
    [{ key: "A", value: "42" }],
    [{ value: "42", valueType: "STRING" }],
    [{ key: "A", value: "42", valueType: "UNKNOWN" }],
  ])("rejects malformed entries %#", entries => {
    expect(
      mapBackendDisplayContentV2(
        propertiesContent(entries),
      ),
    ).toEqual({ kind: "invalid" });
  });

  it("preserves input and entry order", () => {
    const entries = [
      { key: "Z", value: "1", valueType: "INTEGER" },
      { key: "A", value: "true", valueType: "BOOLEAN" },
    ];

    const input = propertiesContent(entries);
    const before = JSON.stringify(input);

    const result = mapBackendDisplayContentV2(input);

    expect(result).toEqual({
      kind: "properties",
      entries,
    });

    expect(JSON.stringify(input)).toBe(before);

    if (result.kind === "properties") {
      expect(result.entries).not.toBe(entries);
      expect(result.entries[0]).not.toBe(entries[0]);
    }
  });
});
