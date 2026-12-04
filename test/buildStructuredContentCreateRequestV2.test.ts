import {
  buildStructuredContentCreateRequestV2,
  type StructuredContentDraftV2,
} from "../src/template/editor/adapters/buildStructuredContentCreateRequestV2";

import {
  CHART_DRAFT_TYPES,
  createChartDraftV2,
  buildChartDraftV2,
} from "../src/template/editor/adapters/buildChartDraftV2";

import {
  createTableDraftV2,
  buildTableDraftV2,
} from "../src/template/editor/adapters/buildTableDraftV2";

import {
  createPropertiesDraftV2,
  buildPropertiesDraftV2,
} from "../src/template/editor/adapters/buildPropertiesDraftV2";

import {
  buildImageDraftV2,
} from "../src/template/editor/adapters/buildImageDraftV2";

const menuId = 10003;
const position = 8;

function prepare(input: StructuredContentDraftV2) {
  return buildStructuredContentCreateRequestV2({
    menuId,
    position,
    input,
  });
}

function requireRequest(input: StructuredContentDraftV2) {
  const result = prepare(input);

  if (!result.ok) {
    throw new Error(result.reason);
  }

  return result.request;
}

describe("Structured content create requests V2", () => {
  it.each(CHART_DRAFT_TYPES)(
    "prepares a %s request",
    chartType => {
      const draft = createChartDraftV2(chartType);

      const request = requireRequest({
        kind: "chart",
        draft,
      });

      expect(request).toEqual({
        menuId,
        position,
        content: {
          ...buildChartDraftV2(draft),
          editable: true,
          updatePeriodInSeconds: 0,
        },
      });

      expect(request.content)
        .not.toHaveProperty("uniqueContentId");

      expect(request.content)
        .not.toHaveProperty("chart.chartId");
    },
  );

  it("prepares typed table content", () => {
    const draft = createTableDraftV2();

    expect(requireRequest({
      kind: "table",
      draft,
    })).toEqual({
      menuId,
      position,
      content: {
        ...buildTableDraftV2(draft),
        editable: true,
        updatePeriodInSeconds: 0,
      },
    });
  });

  it("preserves typed properties", () => {
    const draft = createPropertiesDraftV2();

    expect(requireRequest({
      kind: "properties",
      draft,
    })).toEqual({
      menuId,
      position,
      content: {
        ...buildPropertiesDraftV2(draft),
        editable: true,
        updatePeriodInSeconds: 0,
      },
    });
  });

  it("prepares image data without local metadata", () => {
    const dataInB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

    const size =
      dataInB64.length * 3 / 4 -
      (dataInB64.endsWith("==") ? 2 :
        dataInB64.endsWith("=") ? 1 : 0);

    const draft = {
      name: "sample.png",
      mimeType: "image/png",
      size,
      dataInB64,
    };

    expect(buildImageDraftV2(draft))
      .not.toBeNull();

    expect(requireRequest({
      kind: "image",
      draft,
    }).content).toEqual({
      abstractSiteContentType: "SiteContentImage",
      mimeType: "image/png",
      dataInB64,
      editable: true,
      updatePeriodInSeconds: 0,
    });
  });

  it.each([0, -1, 1.5, NaN, Infinity])(
    "rejects invalid menu ID %s",
    invalidId => {
      expect(
        buildStructuredContentCreateRequestV2({
          menuId: invalidId,
          position,
          input: {
            kind: "chart",
            draft: createChartDraftV2("BarChart"),
          },
        }),
      ).toEqual({
        ok: false,
        reason: "invalidMenu",
      });
    },
  );

  it.each([0, -1, 1.5, NaN, Infinity])(
    "rejects invalid position %s",
    invalidPosition => {
      expect(
        buildStructuredContentCreateRequestV2({
          menuId,
          position: invalidPosition,
          input: {
            kind: "table",
            draft: createTableDraftV2(),
          },
        }),
      ).toEqual({
        ok: false,
        reason: "invalidPosition",
      });
    },
  );

  it("rejects invalid chart values", () => {
    const draft = createChartDraftV2("BarChart");
    draft.points[0].y = "invalid";

    expect(prepare({
      kind: "chart",
      draft,
    })).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("rejects invalid table values", () => {
    const draft = createTableDraftV2();
    draft.rows[0].values[1] = "invalid";

    expect(prepare({
      kind: "table",
      draft,
    })).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("rejects duplicate property keys", () => {
    const draft = createPropertiesDraftV2();
    draft.entries[1].key = draft.entries[0].key;

    expect(prepare({
      kind: "properties",
      draft,
    })).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("rejects invalid image data", () => {
    expect(prepare({
      kind: "image",
      draft: {
        name: "invalid.png",
        mimeType: "image/png",
        size: 3,
        dataInB64: "AAAA",
      },
    })).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("rejects malformed runtime input", () => {
    expect(prepare(
      null as unknown as StructuredContentDraftV2,
    )).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("rejects unknown content types", () => {
    expect(prepare({
      kind: "unsupported",
    } as unknown as StructuredContentDraftV2)).toEqual({
      ok: false,
      reason: "invalidDraft",
    });
  });

  it("does not mutate the source draft", () => {
    const draft = createChartDraftV2("BarChart");
    const before = JSON.stringify(draft);

    requireRequest({
      kind: "chart",
      draft,
    });

    expect(JSON.stringify(draft)).toBe(before);
  });

  it("preserves long integer strings", () => {
    const draft = createPropertiesDraftV2();

    draft.entries = [{
      id: 1,
      key: "Counter",
      value: "9223372036854775807",
      valueType: "LONG",
    }];

    expect(requireRequest({
      kind: "properties",
      draft,
    }).content).toMatchObject({
      propertyEntries: [{
        key: "Counter",
        value: "9223372036854775807",
        valueType: "LONG",
      }],
    });
  });

  it("does not include local table IDs", () => {
    const request = requireRequest({
      kind: "table",
      draft: createTableDraftV2(),
    });

    expect(request.content)
      .not.toHaveProperty("columns");

    expect(request.content)
      .not.toHaveProperty("rows");

    expect(request.content)
      .not.toHaveProperty("uniqueContentId");
  });

  it("keeps all new content IDs absent", () => {
    const inputs: StructuredContentDraftV2[] = [
      {
        kind: "chart",
        draft: createChartDraftV2("BarChart"),
      },
      {
        kind: "table",
        draft: createTableDraftV2(),
      },
      {
        kind: "properties",
        draft: createPropertiesDraftV2(),
      },
    ];

    for (const input of inputs) {
      const request = requireRequest(input);

      expect(request.content)
        .not.toHaveProperty("uniqueContentId");

      expect(request.content)
        .not.toHaveProperty("chart.chartId");
    }
  });
});