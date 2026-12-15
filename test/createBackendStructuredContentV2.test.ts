import {
  createBackendStructuredContentV2,
  executeStructuredContentCreateV2,
  STRUCTURED_CONTENT_WRITES_ENABLED,
} from "../src/template/editor/adapters/createBackendStructuredContentV2";

import type {
  StructuredContentDraftV2,
} from "../src/template/editor/adapters/buildStructuredContentCreateRequestV2";

import {
  createChartDraftV2,
} from "../src/template/editor/adapters/buildChartDraftV2";

import {
  createTableDraftV2,
} from "../src/template/editor/adapters/buildTableDraftV2";

import {
  createPropertiesDraftV2,
} from "../src/template/editor/adapters/buildPropertiesDraftV2";

import type {
  StructuredContentCreateRequestV2,
} from "../src/template/editor/adapters/buildStructuredContentCreateRequestV2";

const menuId = 10003;
const elementId = 20999;

function setup(
  input: StructuredContentDraftV2 = {
    kind: "chart",
    draft: createChartDraftV2("BarChart"),
  },
) {
  let request:
    StructuredContentCreateRequestV2 | undefined;

  let current = true;
  let created = false;

  const before = [
    { backendContentId: 20100, position: 1 },
    { backendContentId: 20101, position: 2 },
  ];

  const client = {
    create: jest.fn(async (
      submitted: StructuredContentCreateRequestV2,
    ) => {
      request = submitted;
      created = true;

      return { elementId };
    }),

    read: jest.fn(async (_id: number) => ({
      ...request?.content,
      uniqueContentId: elementId,
    })),

    loadMenu: jest.fn(async (_id: number) => (
      created
        ? [
            ...before,
            {
              backendContentId: elementId,
              position: 3,
            },
          ]
        : before
    )),
  };

  const onWriteStarted = jest.fn();

  const params = {
    menuId,
    position: 3,
    input,
    client,
    isCurrentAndWritable: () => current,
    onWriteStarted,
  };

  return {
    client,
    params,
    onWriteStarted,
    invalidate: () => { current = false; },
  };
}

describe("Structured content persistence V2", () => {
  it("rejects invalid menu IDs before accessing state", async () => {
    const getState = jest.fn();

    expect(STRUCTURED_CONTENT_WRITES_ENABLED)
      .toBe(false);

    await expect(
      createBackendStructuredContentV2({
        ...setup().params,
        input: {
          kind: "chart",
          draft: createChartDraftV2("LineChart"),
        },
        getState,
        isCurrent: () => true,

      menuId: 0,
}),
    ).rejects.toMatchObject({
      code: "writesDisabled",
      writeAttempted: false,
    });

    expect(getState).not.toHaveBeenCalled();
  });

  it.each(["PieChart", "BarChart"] as const)(
    "rejects %s writes when state is missing",
    async chartType => {
      const getState = jest.fn();
      const onWriteStarted = jest.fn();

      await expect(
        createBackendStructuredContentV2({
          ...setup().params,
          input: {
            kind: "chart",
            draft: createChartDraftV2(chartType),
          },
          getState,
          isCurrent: () => true,
          onWriteStarted,
        }),
      ).rejects.toMatchObject({
        code: "writesDisabled",
        writeAttempted: false,
      });

      expect(getState).toHaveBeenCalledTimes(1);
      expect(onWriteStarted).not.toHaveBeenCalled();
    },
  );

  it("creates and verifies a chart", async () => {
    const { client, params, onWriteStarted } = setup();

    await expect(
      executeStructuredContentCreateV2(params),
    ).resolves.toBe(elementId);

    expect(client.create).toHaveBeenCalledTimes(1);

    expect(client.read)
      .toHaveBeenCalledWith(elementId);

    expect(client.loadMenu)
      .toHaveBeenCalledTimes(2);

    expect(onWriteStarted)
      .toHaveBeenCalledTimes(1);

    expect(client.create.mock.calls[0][0])
      .toMatchObject({
        menuId,
        position: 3,
        content: {
          abstractSiteContentType: "SiteContentChart",
          editable: true,
        },
      });
  });

  it("creates and verifies a table", async () => {
    const { params } = setup({
      kind: "table",
      draft: createTableDraftV2(),
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).resolves.toBe(elementId);
  });

  it("creates and verifies properties", async () => {
    const { params } = setup({
      kind: "properties",
      draft: createPropertiesDraftV2(),
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).resolves.toBe(elementId);
  });

  it("creates and verifies image content", async () => {
    const dataInB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

    const size =
      dataInB64.length * 3 / 4 - 1;

    const { params } = setup({
      kind: "image",
      draft: {
        name: "test.png",
        mimeType: "image/png",
        size,
        dataInB64,
      },
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).resolves.toBe(elementId);
  });

  it("rejects unauthorized operations before loading", async () => {
    const { client, params, invalidate } = setup();

    invalidate();

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "notAuthorized",
      writeAttempted: false,
    });

    expect(client.loadMenu).not.toHaveBeenCalled();
    expect(client.create).not.toHaveBeenCalled();
  });

  it("rejects invalid drafts before API access", async () => {
    const draft = createChartDraftV2("BarChart");

    draft.points[0].y = "invalid";

    const { client, params } = setup({
      kind: "chart",
      draft,
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "invalidDraft",
      writeAttempted: false,
    });

    expect(client.loadMenu).not.toHaveBeenCalled();
    expect(client.create).not.toHaveBeenCalled();
  });

  it("rejects stale append positions", async () => {
    const { client, params } = setup();

    await expect(
      executeStructuredContentCreateV2({
        ...params,
        position: 4,
      }),
    ).rejects.toMatchObject({
      code: "menuConflict",
      writeAttempted: false,
    });

    expect(client.create).not.toHaveBeenCalled();
  });

  it("rejects a session change before POST", async () => {
    const { client, params, invalidate } = setup();

    client.loadMenu.mockImplementationOnce(async () => {
      invalidate();
      return [];
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "staleSession",
      writeAttempted: false,
    });

    expect(client.create).not.toHaveBeenCalled();
  });

  it("rechecks the session after the write callback", async () => {
    const { client, params, invalidate } = setup();

    await expect(
      executeStructuredContentCreateV2({
        ...params,
        onWriteStarted: invalidate,
      }),
    ).rejects.toMatchObject({
      code: "staleSession",
      writeAttempted: false,
    });

    expect(client.create).not.toHaveBeenCalled();
  });

  it("rejects a session change after POST", async () => {
    const { client, params, invalidate } = setup();

    client.create.mockImplementationOnce(async () => {
      invalidate();
      return { elementId };
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "staleSession",
      writeAttempted: true,
    });

    expect(client.read).not.toHaveBeenCalled();
  });

  it("never retries a failed POST", async () => {
    const { client, params } = setup();

    client.create.mockRejectedValueOnce(
      new Error("HTTP 503"),
    );

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "requestFailed",
      writeAttempted: true,
    });

    expect(client.create).toHaveBeenCalledTimes(1);
    expect(client.read).not.toHaveBeenCalled();
  });

  it("rejects invalid server IDs", async () => {
    const { client, params } = setup();

    client.create.mockResolvedValueOnce({
      elementId: 0,
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "invalidResponse",
      writeAttempted: true,
    });
  });

  it("rejects IDs already assigned to the menu", async () => {
    const { client, params } = setup();

    client.create.mockResolvedValueOnce({
      elementId: 20100,
    });

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "invalidResponse",
      writeAttempted: true,
    });
  });

  it("rejects mismatched saved content", async () => {
    const { client, params } = setup();

    client.read.mockImplementationOnce(async () => ({
      uniqueContentId: elementId,
      abstractSiteContentType: "SiteContentText",
    }));

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "verificationFailed",
      writeAttempted: true,
    });
  });

  it("rejects missing menu assignment after creation", async () => {
    const { client, params } = setup();

    const entries = [
      { backendContentId: 20100, position: 1 },
      { backendContentId: 20101, position: 2 },
    ];

    client.loadMenu
      .mockResolvedValueOnce(entries)
      .mockResolvedValueOnce(entries);

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "verificationFailed",
      writeAttempted: true,
    });
  });

  it("rejects duplicate existing menu entries", async () => {
    const { client, params } = setup();

    client.loadMenu.mockResolvedValueOnce([
      { backendContentId: 20100, position: 1 },
      { backendContentId: 20100, position: 2 },
    ]);

    await expect(
      executeStructuredContentCreateV2(params),
    ).rejects.toMatchObject({
      code: "menuConflict",
      writeAttempted: false,
    });

    expect(client.create).not.toHaveBeenCalled();
  });
});

import {
  executeStructuredContentCreateV2 as executeImageCreate,
} from "@/template/editor/adapters/createBackendStructuredContentV2";

describe("Image creation through structured executor", () => {
  test("creates, reads back and verifies menu assignment", async () => {
    const dataInB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

    let saved: Record<string, unknown> | undefined;

    const create = jest.fn(async request => {
      saved = {
        ...request.content,
        uniqueContentId: 901,
      };

      return { elementId: 901 };
    });

    const read = jest.fn(async () => saved);

    const loadMenu = jest.fn(async () =>
      saved
        ? [{ backendContentId: 901, position: 1 }]
        : []
    );

    const result = await executeImageCreate({
      menuId: 10003,
      position: 1,
      input: {
        kind: "image",
        draft: {
          name: "test.png",
          mimeType: "image/png",
          size: Buffer.from(dataInB64, "base64").length,
          dataInB64,
        },
      },
      isCurrentAndWritable: () => true,
      client: { create, read, loadMenu },
    });

    expect(result).toBe(901);
    expect(create).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(901);
    expect(loadMenu).toHaveBeenCalledTimes(2);

    expect(saved).toMatchObject({
      uniqueContentId: 901,
      abstractSiteContentType: "SiteContentImage",
      mimeType: "image/png",
      dataInB64,
      editable: true,
    });
  });
});
