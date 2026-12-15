import { buildPropertiesDraftV2, createPropertiesDraftV2, readPropertiesDraftV2 } from "../src/template/editor/adapters/buildPropertiesDraftV2";
import { buildStructuredContentCreateRequestV2 } from "../src/template/editor/adapters/buildStructuredContentCreateRequestV2";
import { buildTableDraftV2, createTableDraftV2, readTableDraftV2 } from "../src/template/editor/adapters/buildTableDraftV2";
import {
  executeBackendChartUpdateV2,
  saveBackendChartWithConflictCheckV2,
  STRUCTURED_CONTENT_UPDATES_ENABLED,
  type ChartUpdateClientV2,
} from "../src/template/editor/adapters/saveBackendChartWithConflictCheckV2";

import {
  createChartDraftV2,
  buildChartDraftV2,
  CHART_DRAFT_TYPES,
  type ChartDraftType,
} from "../src/template/editor/adapters/buildChartDraftV2";

const elementId = 20114;
const chartId = 91;

function setup(chartType: ChartDraftType = "BarChart") {
  const draft = createChartDraftV2(chartType);

  draft.title = "Original";
  draft.seriesLabel = "Energy";

  const preview = buildChartDraftV2(draft);

  if (!preview) {
    throw new Error("Invalid fixture");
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
    },
  };

  let current = true;
  let stored: unknown = original;

  const read = jest.fn(
    async (_id: number): Promise<unknown> => stored,
  );

  const update = jest.fn(
    async (
      _id: number,
      request: Parameters<ChartUpdateClientV2["update"]>[1],
      isCurrent: () => boolean,
      markWriteStarted: () => void,
    ) => {
      if (!isCurrent()) {
        throw new Error("Stale session");
      }

      markWriteStarted();

      stored = request.content;
    },
  );

  const onWriteStarted = jest.fn();

  draft.title = "Updated";
  draft.points[0].y = "75.5";

  const params = {
    elementId,
    original,
    draft,
    client: { read, update },
    isCurrentAndWritable: () => current,
    onWriteStarted,
  };

  return {
    params,
    original,
    draft,
    read,
    update,
    onWriteStarted,
    invalidate: () => { current = false; },
  };
}

describe("Backend chart update with conflict check V2", () => {
  it("keeps live backend updates disabled", async () => {
    const getState = jest.fn();

    expect(STRUCTURED_CONTENT_UPDATES_ENABLED)
      .toBe(false);

    await expect(
      saveBackendChartWithConflictCheckV2({
        ...setup().params,
        getState,
        isCurrent: () => true,
      }),
    ).rejects.toMatchObject({
      code: "writesDisabled",
      writeAttempted: false,
    });

    expect(getState).not.toHaveBeenCalled();
  });

  it.each(CHART_DRAFT_TYPES)(
    "updates and verifies %s",
    async chartType => {
      const {
        params,
        read,
        update,
        onWriteStarted,
      } = setup(chartType);

      await expect(
        executeBackendChartUpdateV2(params),
      ).resolves.toBeUndefined();

      expect(read).toHaveBeenCalledTimes(2);
      expect(update).toHaveBeenCalledTimes(1);

      expect(onWriteStarted)
        .toHaveBeenCalledTimes(1);

      expect(update.mock.calls[0][0])
        .toBe(elementId);

      expect(update.mock.calls[0][1])
        .toMatchObject({
          content: {
            uniqueContentId: elementId,
            editable: true,
            updatePeriodInSeconds: 60,
            chart: {
              chartId,
              chartType,
              title: "Updated",
            },
          },
        });
    },
  );

  it("rejects unauthorized updates before reading", async () => {
    const {
      params,
      read,
      update,
      invalidate,
    } = setup();

    invalidate();

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "notAuthorized",
      writeAttempted: false,
    });

    expect(read).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects invalid drafts before API access", async () => {
    const { params, draft, read, update } = setup();

    draft.points[0].y = "invalid";

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "invalidDraft",
      writeAttempted: false,
    });

    expect(read).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects a concurrent title change", async () => {
    const {
      params,
      original,
      read,
      update,
    } = setup();

    read.mockResolvedValueOnce({
      ...original,
      chart: {
        ...original.chart,
        title: "Changed by another editor",
      },
    });

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "contentConflict",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("rejects changed metadata", async () => {
    const {
      params,
      original,
      read,
      update,
    } = setup();

    read.mockResolvedValueOnce({
      ...original,
      updatePeriodInSeconds: 120,
    });

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "contentConflict",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("ignores object property ordering", async () => {
    const { params, original, read, update } = setup();

    const reordered = Object.fromEntries(
      Object.entries(original).reverse(),
    );

    read.mockResolvedValueOnce(reordered);

    await expect(
      executeBackendChartUpdateV2(params),
    ).resolves.toBeUndefined();

    expect(update).toHaveBeenCalledTimes(1);
  });

  it("rejects a session change after GET", async () => {
    const {
      params,
      original,
      read,
      update,
      invalidate,
    } = setup();

    read.mockImplementationOnce(async () => {
      invalidate();
      return original;
    });

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "staleSession",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("rejects a session change before writing", async () => {
    const { params, invalidate, read } = setup();

    await expect(
      executeBackendChartUpdateV2({
        ...params,
        onWriteStarted: invalidate,
      }),
    ).rejects.toMatchObject({
      code: "staleSession",
      writeAttempted: false,
    });

    expect(read).toHaveBeenCalledTimes(1);
  });

  it("never retries a failed PUT", async () => {
    const { params, update, read } = setup();

    update.mockImplementationOnce(
      async (_id, _request, _current, markStarted) => {
        markStarted();

        throw new Error("HTTP 503");
      },
    );

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "requestFailed",
      writeAttempted: true,
    });

    expect(update).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("rejects a mismatched readback", async () => {
    const {
      params,
      original,
      read,
      update,
    } = setup();

    read.mockResolvedValueOnce(original);
    read.mockResolvedValueOnce(original);

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "verificationFailed",
      writeAttempted: true,
    });

    expect(update).toHaveBeenCalledTimes(1);
  });

  it("rejects a session change after PUT", async () => {
    const {
      params,
      update,
      read,
      invalidate,
    } = setup();

    update.mockImplementationOnce(
      async (_id, _request, _current, markStarted) => {
        markStarted();
        invalidate();
      },
    );

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "staleSession",
      writeAttempted: true,
    });

    expect(read).toHaveBeenCalledTimes(1);
  });

  it("allows additional server metadata on readback", async () => {
    const { params, original, read, update } = setup();

    read.mockResolvedValueOnce(original);

    read.mockImplementationOnce(async () => ({
      ...update.mock.calls[0][1].content,
      serverMetadata: "generated",
    }));

    await expect(
      executeBackendChartUpdateV2(params),
    ).resolves.toBeUndefined();
  });

  it("avoids a PUT when the content is unchanged", async () => {
    const { params, draft, read, update } = setup();

    draft.title = "Original";
    draft.points[0].y = "10";

    await expect(
      executeBackendChartUpdateV2(params),
    ).resolves.toBeUndefined();

    expect(read).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects an update without write confirmation", async () => {
    const { params, update } = setup();

    update.mockResolvedValueOnce(undefined);

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "verificationFailed",
      writeAttempted: false,
    });
  });
});

describe("Image PUT through shared update executor", () => {
  const previous =
    "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAPUlEQVR42mOUK97HQEvAxEBjMGrBCLCABavow/hmMsySX1g7GgejFoxaMGrBqAWjFgyQBYyjDa9RCwa/BQDWSgXfUiV5OQAAAABJRU5ErkJggg==";

  const next =
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAGklEQVR42mPUWBDAQApgYiARjGoY1TB0NAAAi2UBOGE5HhMAAAAASUVORK5CYII=";

  function imageSetup() {
    const original = {
      abstractSiteContentType: "SiteContentImage",
      uniqueContentId: elementId,
      editable: true,
      updatePeriodInSeconds: 60,
      mimeType: "image/png",
      dataInB64: previous,
    };

    let stored: unknown = original;

    const read = jest.fn(async (_id: number) => stored);

    const update = jest.fn(async (
      _id: number,
      request: Parameters<ChartUpdateClientV2["update"]>[1],
      _current: () => boolean,
      markStarted: () => void,
    ) => {
      markStarted();
      stored = request.content;
    });

    const params = {
      elementId,
      original,
      draft: {
        name: "replacement.png",
        mimeType: "image/png",
        size: Buffer.from(next, "base64").length,
        dataInB64: next,
      },
      client: { read, update },
      isCurrentAndWritable: () => true,
    };

    return { params, read, update, original };
  }

  it("replaces image while preserving identity and metadata", async () => {
    const { params, read, update, original } = imageSetup();

    await executeBackendChartUpdateV2(params);

    expect(read).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledTimes(1);

    expect(update.mock.calls[0][1].content).toEqual({
      ...original,
      dataInB64: next,
    });
  });

  it("blocks locked images", async () => {
    const { params, update } = imageSetup();

    params.original.editable = false;

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({ code: "invalidDraft" });

    expect(update).not.toHaveBeenCalled();
  });

  it("blocks concurrent image changes", async () => {
    const { params, read, update, original } = imageSetup();

    read.mockResolvedValueOnce({
      ...original,
      updatePeriodInSeconds: 120,
    });

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({ code: "contentConflict" });

    expect(update).not.toHaveBeenCalled();
  });

  it("blocks invalid image data", async () => {
    const { params, update } = imageSetup();

    params.draft.dataInB64 = "invalid";

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({ code: "invalidDraft" });

    expect(update).not.toHaveBeenCalled();
  });
});


describe("Table PUT through shared update executor", () => {
  function tableSetup() {
    const initial = createTableDraftV2();
    const content = buildTableDraftV2(initial);

    if (!content) throw new Error("Invalid table fixture");

    const original = {
      ...content,
      uniqueContentId: elementId,
      editable: true,
      updatePeriodInSeconds: 60,
    };

    const draft = readTableDraftV2(original);

    if (!draft) throw new Error("Table import failed");

    let stored: unknown = original;

    const read = jest.fn(async (_id: number) => stored);

    const update = jest.fn(async (
      _id: number,
      request: Parameters<ChartUpdateClientV2["update"]>[1],
      _current: () => boolean,
      markStarted: () => void,
    ) => {
      markStarted();
      stored = request.content;
    });

    const params = {
      elementId,
      original,
      draft,
      client: { read, update },
      isCurrentAndWritable: () => true,
    };

    return { params, original, draft, read, update };
  }

  it("round trips all stored values and types", () => {
    const { original, draft } = tableSetup();

    expect(buildTableDraftV2(draft)).toMatchObject({
      header: original.header,
      dataType: original.dataType,
      data: original.data,
    });
  });

  it("updates table cells while preserving identity", async () => {
    const { params, original, draft, read, update } = tableSetup();

    draft.rows[0].values[1] = "99.5";

    await executeBackendChartUpdateV2(params);

    expect(read).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledTimes(1);

    expect(update.mock.calls[0][1].content).toEqual({
      ...original,
      data: [
        ["A1", "99.5", "true"],
        ["A2", "20.5", "false"],
      ],
    });
  });

  it("updates table structure", async () => {
    const { params, draft, update } = tableSetup();

    draft.columns.push({
      id: 4, name: "D", type: "INTEGER",
    });

    draft.rows.forEach(row => row.values.push("10"));

    await executeBackendChartUpdateV2(params);

    expect(update.mock.calls[0][1].content).toMatchObject({
      header: ["A", "B", "C", "D"],
      dataType: ["STRING", "DOUBLE", "BOOLEAN", "INTEGER"],
    });
  });

  it("rejects invalid table drafts", async () => {
    const { params, draft, update } = tableSetup();

    draft.rows[0].values[1] = "invalid";

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "invalidDraft",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("rejects concurrent table changes", async () => {
    const { params, original, draft, read, update } = tableSetup();

    draft.rows[0].values[1] = "99.5";

    read.mockResolvedValueOnce({
      ...original,
      data: [
        ["A1", "22.5", "true"],
        ["A2", "20.5", "false"],
      ],
    });

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "contentConflict",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });
});


describe("Properties POST and PUT", () => {
  function propertiesSetup() {
    const content = buildPropertiesDraftV2(
      createPropertiesDraftV2(),
    );

    if (!content) throw new Error("Invalid properties fixture");

    const original = {
      ...content,
      uniqueContentId: elementId,
      editable: true,
      updatePeriodInSeconds: 60,
    };

    const draft = readPropertiesDraftV2(original);

    if (!draft) throw new Error("Properties import failed");

    let stored: unknown = original;

    const read = jest.fn(async (_id: number) => stored);

    const update = jest.fn(async (
      _id: number,
      request: Parameters<ChartUpdateClientV2["update"]>[1],
      _current: () => boolean,
      markStarted: () => void,
    ) => {
      markStarted();
      stored = request.content;
    });

    const params = {
      elementId,
      original,
      draft,
      client: { read, update },
      isCurrentAndWritable: () => true,
    };

    return { params, original, draft, read, update };
  }

  it("builds a Properties create request", () => {
    const draft = createPropertiesDraftV2();

    expect(buildStructuredContentCreateRequestV2({
      menuId: 10001,
      position: 1,
      input: { kind: "properties", draft },
    })).toMatchObject({
      ok: true,
      request: {
        menuId: 10001,
        position: 1,
        content: {
          ...buildPropertiesDraftV2(draft),
          editable: true,
          updatePeriodInSeconds: 0,
        },
      },
    });
  });

  it("imports properties without losing values or types", () => {
    const { original, draft } = propertiesSetup();

    expect(buildPropertiesDraftV2(draft)).toMatchObject({
      propertyEntries: original.propertyEntries,
    });
  });

  it("updates properties while preserving identity", async () => {
    const { params, original, draft, read, update } =
      propertiesSetup();

    draft.entries[0].value = "Updated system";

    await executeBackendChartUpdateV2(params);

    expect(read).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledTimes(1);

    expect(update.mock.calls[0][1].content).toEqual({
      ...original,
      propertyEntries:
        buildPropertiesDraftV2(draft)?.propertyEntries,
    });
  });

  it("rejects duplicate property keys", async () => {
    const { params, draft, update } = propertiesSetup();

    draft.entries[1].key = draft.entries[0].key;

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "invalidDraft",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("rejects concurrent changes", async () => {
    const { params, original, draft, read, update } =
      propertiesSetup();

    draft.entries[0].value = "Updated system";

    read.mockResolvedValueOnce({
      ...original,
      updatePeriodInSeconds: 120,
    });

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      code: "contentConflict",
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });

  it("rejects locked properties", async () => {
    const { params, original, update } = propertiesSetup();

    original.editable = false;

    await expect(
      executeBackendChartUpdateV2(params),
    ).rejects.toMatchObject({
      writeAttempted: false,
    });

    expect(update).not.toHaveBeenCalled();
  });
});
