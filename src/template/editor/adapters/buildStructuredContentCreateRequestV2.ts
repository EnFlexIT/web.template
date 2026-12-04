import {
  buildChartDraftV2,
  type ChartDraft,
} from "./buildChartDraftV2";

import {
  buildTableDraftV2,
  type TableDraft,
} from "./buildTableDraftV2";

import {
  buildImageDraftV2,
  type ImageDraft,
} from "./buildImageDraftV2";

import {
  buildPropertiesDraftV2,
  type PropertiesDraft,
} from "./buildPropertiesDraftV2";

export type StructuredContentDraftV2 =
  | { kind: "chart"; draft: ChartDraft }
  | { kind: "table"; draft: TableDraft }
  | { kind: "image"; draft: ImageDraft }
  | { kind: "properties"; draft: PropertiesDraft };

type StructuredPreviewContentV2 = NonNullable<
  | ReturnType<typeof buildChartDraftV2>
  | ReturnType<typeof buildTableDraftV2>
  | ReturnType<typeof buildImageDraftV2>
  | ReturnType<typeof buildPropertiesDraftV2>
>;

export type StructuredNewContentV2 =
  StructuredPreviewContentV2 & {
    editable: true;
    updatePeriodInSeconds: 0;
  };

export interface StructuredContentCreateRequestV2 {
  menuId: number;
  position: number;
  content: StructuredNewContentV2;
}

export interface StructuredContentCreateParamsV2 {
  menuId: number;
  position: number;
  input: StructuredContentDraftV2;
}

export type StructuredContentCreateResultV2 =
  | {
      ok: true;
      request: StructuredContentCreateRequestV2;
    }
  | {
      ok: false;
      reason:
        | "invalidMenu"
        | "invalidPosition"
        | "invalidDraft";
    };

function buildValidatedContent(
  input: StructuredContentDraftV2,
): StructuredPreviewContentV2 | null {
  switch (input.kind) {
    case "chart":
      return buildChartDraftV2(input.draft);

    case "table":
      return buildTableDraftV2(input.draft);

    case "image":
      return buildImageDraftV2(input.draft);

    case "properties":
      return buildPropertiesDraftV2(input.draft);

    default:
      return null;
  }
}

/**
 * Builds a candidate create payload without persistent IDs.
 *
 * New content is intentionally separate from persisted
 * AbstractSiteContent, which requires uniqueContentId.
 *
 * No API calls are performed here.
 * Backend contract verification remains required.
 */
export function buildStructuredContentCreateRequestV2({
  menuId,
  position,
  input,
}: StructuredContentCreateParamsV2):
  StructuredContentCreateResultV2 {

  if (
    !Number.isSafeInteger(menuId) ||
    menuId <= 0
  ) {
    return {
      ok: false,
      reason: "invalidMenu",
    };
  }

  if (
    !Number.isSafeInteger(position) ||
    position <= 0
  ) {
    return {
      ok: false,
      reason: "invalidPosition",
    };
  }

  let validated: StructuredPreviewContentV2 | null;

  try {
    validated = buildValidatedContent(input);
  } catch {
    return {
      ok: false,
      reason: "invalidDraft",
    };
  }

  if (!validated) {
    return {
      ok: false,
      reason: "invalidDraft",
    };
  }

  return {
    ok: true,
    request: {
      menuId,
      position,
      content: {
        ...validated,
        editable: true,
        updatePeriodInSeconds: 0,
      },
    },
  };
}