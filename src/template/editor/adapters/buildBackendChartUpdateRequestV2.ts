import { buildPropertiesDraftV2, readPropertiesDraftV2, type PropertiesDraft } from "./buildPropertiesDraftV2";
import { buildTableDraftV2, readTableDraftV2, type TableDraft } from "./buildTableDraftV2";
import { buildImageDraftV2, type ImageDraft } from "./buildImageDraftV2";
import {
  buildChartDraftV2,
  type ChartDraft,
} from "./buildChartDraftV2";

import {
  readChartDraftV2,
} from "./readChartDraftV2";

type RecordValue = Record<string, unknown>;

export interface BackendChartUpdateParamsV2 {
  elementId: number;
  original: unknown;
  draft: ChartDraft;
}

export type BackendChartUpdateResultV2 =
  | {
      ok: true;
      request: {
        content: RecordValue;
      };
    }
  | {
      ok: false;
      reason:
        | "invalidId"
        | "invalidOriginal"
        | "notEditable"
        | "unsupportedChart"
        | "invalidDraft"
        | "chartTypeChanged"
        | "missingChartId"
        | "unsupportedEntryMetadata";
    };

function isRecord(
  value: unknown,
): value is RecordValue {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isPositiveId(
  value: unknown,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

function hasSupportedEntryFields(
  entry: unknown,
): boolean {
  if (!isRecord(entry)) return false;

  const common = ["xValueType", "value"];

  const allowed =
    entry.xValueType === "Category"
      ? [...common, "category"]
      : entry.xValueType === "Numeric"
        ? [...common, "xValue"]
        : entry.xValueType === "DateTime"
          ? [...common, "isoDateTime"]
          : [];

  return (
    allowed.length > 0 &&
    Object.keys(entry).every(
      key => allowed.includes(key),
    )
  );
}

/**
 * Prepares an update candidate for an existing chart.
 *
 * Preserves existing content and chart identity.
 * Preserves outer content, chart and series metadata.
 * Rejects unsupported entry metadata instead of losing it.
 *
 * Never performs API requests.
 * Backend persistence requires contract verification.
 */
export function buildBackendChartUpdateRequestV2({
  elementId,
  original,
  draft,
}: BackendChartUpdateParamsV2):
  BackendChartUpdateResultV2 {

  if (!isPositiveId(elementId)) {
    return {
      ok: false,
      reason: "invalidId",
    };
  }

  if (
    !isRecord(original) ||
    original.abstractSiteContentType !== "SiteContentChart" ||
    original.uniqueContentId !== elementId ||
    !isRecord(original.chart)
  ) {
    return {
      ok: false,
      reason: "invalidOriginal",
    };
  }

  if (original.editable !== true) {
    return {
      ok: false,
      reason: "notEditable",
    };
  }

  const originalDraft = readChartDraftV2(original);

  if (!originalDraft) {
    return {
      ok: false,
      reason: "unsupportedChart",
    };
  }

  const originalChart = original.chart;

  if (!isPositiveId(originalChart.chartId)) {
    return {
      ok: false,
      reason: "missingChartId",
    };
  }

  if (
    !Array.isArray(originalChart.dataSeries) ||
    originalChart.dataSeries.length !== 1 ||
    !isRecord(originalChart.dataSeries[0])
  ) {
    return {
      ok: false,
      reason: "unsupportedChart",
    };
  }

  const originalSeries = originalChart.dataSeries[0];

  if (
    !Array.isArray(originalSeries.entries) ||
    !originalSeries.entries.every(
      hasSupportedEntryFields,
    )
  ) {
    return {
      ok: false,
      reason: "unsupportedEntryMetadata",
    };
  }

  let validated: ReturnType<typeof buildChartDraftV2>;

  try {
    if (
      !draft ||
      typeof draft.title !== "string" ||
      typeof draft.seriesLabel !== "string" ||
      typeof draft.showLegend !== "boolean" ||
      draft.title.length > 200 ||
      draft.seriesLabel.length > 200 ||
      !Array.isArray(draft.points) ||
      draft.points.some(
        point =>
          typeof point?.x !== "string" ||
          typeof point?.y !== "string" ||
          point.x.length > 200 ||
          point.y.length > 200,
      )
    ) {
      return {
        ok: false,
        reason: "invalidDraft",
      };
    }

    validated = buildChartDraftV2(draft);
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

  if (draft.chartType !== originalDraft.chartType) {
    return {
      ok: false,
      reason: "chartTypeChanged",
    };
  }

  const nextChart = validated.chart;
  const nextSeries = nextChart.dataSeries[0];

  const content = {
    ...original,
    chart: {
      ...originalChart,
      title: nextChart.title,
      showLegend: nextChart.showLegend,
      dataSeries: [{
        ...originalSeries,
        label: nextSeries.label,
        entries: nextSeries.entries,
      }],
    },
  };

  return {
    ok: true,
    request: {
      content,
    },
  };
}

export function readBackendImageDraftV2(
  value: unknown,
): ImageDraft | null {
  if (
    !isRecord(value) ||
    value.abstractSiteContentType !== "SiteContentImage" ||
    typeof value.mimeType !== "string" ||
    typeof value.dataInB64 !== "string"
  ) {
    return null;
  }

  const data = value.dataInB64;
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;

  const draft: ImageDraft = {
    name: "image",
    mimeType: value.mimeType,
    dataInB64: data,
    size: data.length * 3 / 4 - padding,
  };

  return buildImageDraftV2(draft) ? draft : null;
}

export type BackendStructuredUpdateParamsV2 =
  Omit<BackendChartUpdateParamsV2, "draft"> & {
    draft: ChartDraft | ImageDraft | TableDraft | PropertiesDraft;
  };

export function buildBackendStructuredUpdateRequestV2({
  elementId,
  original,
  draft,
}: BackendStructuredUpdateParamsV2): BackendChartUpdateResultV2 {
  if ("chartType" in draft) {
    return buildBackendChartUpdateRequestV2({
      elementId, original, draft,
    });
  }

  if (!isPositiveId(elementId)) {
    return { ok: false, reason: "invalidId" };
  }

  if ("entries" in draft) {
    if (
      !isRecord(original) ||
      original.abstractSiteContentType !== "SiteContentProperties" ||
      original.uniqueContentId !== elementId
    ) {
      return { ok: false, reason: "invalidOriginal" };
    }

    if (original.editable !== true) {
      return { ok: false, reason: "notEditable" };
    }

    if (!readPropertiesDraftV2(original)) {
      return { ok: false, reason: "invalidOriginal" };
    }

    let validated: ReturnType<typeof buildPropertiesDraftV2>;

    try {
      validated = buildPropertiesDraftV2(draft);
    } catch {
      return { ok: false, reason: "invalidDraft" };
    }

    if (!validated) {
      return { ok: false, reason: "invalidDraft" };
    }

    return {
      ok: true,
      request: {
        content: {
          ...original,
          propertyEntries: validated.propertyEntries,
        },
      },
    };
  }

  if ("columns" in draft) {
    if (
      !isRecord(original) ||
      original.abstractSiteContentType !== "SiteContentTableWithValues" ||
      original.uniqueContentId !== elementId
    ) {
      return { ok: false, reason: "invalidOriginal" };
    }

    if (original.editable !== true) {
      return { ok: false, reason: "notEditable" };
    }

    if (!readTableDraftV2(original)) {
      return { ok: false, reason: "invalidOriginal" };
    }

    let validated: ReturnType<typeof buildTableDraftV2>;

    try {
      validated = buildTableDraftV2(draft);
    } catch {
      return { ok: false, reason: "invalidDraft" };
    }

    if (!validated) {
      return { ok: false, reason: "invalidDraft" };
    }

    return {
      ok: true,
      request: {
        content: {
          ...original,
          header: validated.header,
          dataType: validated.dataType,
          data: validated.data,
        },
      },
    };
  }

  if (
    !isRecord(original) ||
    original.abstractSiteContentType !== "SiteContentImage" ||
    original.uniqueContentId !== elementId
  ) {
    return { ok: false, reason: "invalidOriginal" };
  }

  if (original.editable !== true) {
    return { ok: false, reason: "notEditable" };
  }

  const validated = buildImageDraftV2(draft);

  if (!validated) {
    return { ok: false, reason: "invalidDraft" };
  }

  return {
    ok: true,
    request: {
      content: {
        ...original,
        mimeType: validated.mimeType,
        dataInB64: validated.dataInB64,
      },
    },
  };
}
