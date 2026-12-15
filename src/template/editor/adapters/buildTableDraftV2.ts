import {
  mapBackendDisplayContentV2,
} from "./mapBackendDisplayContentV2";

export const TABLE_VALUE_TYPES = [
  "STRING",
  "BOOLEAN",
  "INTEGER",
  "LONG",
  "DOUBLE",
] as const;

export type TableValueType =
  typeof TABLE_VALUE_TYPES[number];

export interface TableDraftColumn {
  id: number;
  name: string;
  type: TableValueType;
}

export interface TableDraftRow {
  id: number;
  values: string[];
}

export interface TableDraft {
  columns: TableDraftColumn[];
  rows: TableDraftRow[];
}

export const MAX_TABLE_COLUMNS = 20;
export const MAX_TABLE_ROWS = 100;
export const MAX_TABLE_CELL_LENGTH = 1000;

export function defaultTableValue(
  type: TableValueType,
): string {
  if (type === "BOOLEAN") return "false";
  if (type === "STRING") return "";
  return "0";
}

export function normalizeTableDraftValue(
  value: string,
  type: TableValueType,
): string | null {
  if (
    typeof value !== "string" ||
    value.length > MAX_TABLE_CELL_LENGTH
  ) {
    return null;
  }

  if (type === "STRING") return value;

  const normalized = value.trim();

  if (type === "BOOLEAN") {
    const boolean = normalized.toLowerCase();

    return boolean === "true" || boolean === "false"
      ? boolean
      : null;
  }

  if (type === "INTEGER" || type === "LONG") {
    if (!/^[+-]?\d+$/.test(normalized)) {
      return null;
    }

    const negative = normalized.startsWith("-");

    const digits = normalized
      .replace(/^[+-]/, "")
      .replace(/^0+(?=\d)/, "");

    const limit =
      type === "INTEGER"
        ? negative
          ? "2147483648"
          : "2147483647"
        : negative
          ? "9223372036854775808"
          : "9223372036854775807";

    if (
      digits.length > limit.length ||
      (
        digits.length === limit.length &&
        digits > limit
      )
    ) {
      return null;
    }

    return negative && digits !== "0"
      ? `-${digits}`
      : digits;
  }

  if (type === "DOUBLE") {
    const decimal = normalized.replace(",", ".");

    if (
      !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
        .test(decimal)
    ) {
      return null;
    }

    const number = Number(decimal);

    if (!Number.isFinite(number)) return null;

    const mantissa = decimal.split(/[eE]/)[0];

    if (number === 0 && /[1-9]/.test(mantissa)) {
      return null;
    }

    // Preserve the decimal string for the content model.
    return decimal;
  }

  return null;
}

export function createTableDraftV2(): TableDraft {
  return {
    columns: [
      { id: 1, name: "A", type: "STRING" },
      { id: 2, name: "B", type: "DOUBLE" },
      { id: 3, name: "C", type: "BOOLEAN" },
    ],
    rows: [
      { id: 1, values: ["A1", "10.5", "true"] },
      { id: 2, values: ["A2", "20.5", "false"] },
    ],
  };
}

export function buildTableDraftV2(
  draft: TableDraft,
) {
  if (
    draft.columns.length === 0 ||
    draft.columns.length > MAX_TABLE_COLUMNS ||
    draft.rows.length > MAX_TABLE_ROWS
  ) {
    return null;
  }

  if (
    new Set(draft.columns.map(c => c.id)).size !==
      draft.columns.length ||
    new Set(draft.rows.map(r => r.id)).size !==
      draft.rows.length
  ) {
    return null;
  }

  const header = draft.columns.map(
    column => column.name.trim(),
  );

  if (
    header.some(name => !name || name.length > 200) ||
    new Set(header).size !== header.length
  ) {
    return null;
  }

  const dataType = draft.columns.map(
    column => column.type,
  );

  if (
    dataType.some(
      type => !TABLE_VALUE_TYPES.includes(type),
    )
  ) {
    return null;
  }

  const data: string[][] = [];

  for (const row of draft.rows) {
    if (row.values.length !== dataType.length) {
      return null;
    }

    const values: string[] = [];

    for (let i = 0; i < dataType.length; i++) {
      const normalized = normalizeTableDraftValue(
        row.values[i],
        dataType[i],
      );

      if (normalized === null) return null;

      values.push(normalized);
    }

    data.push(values);
  }

  // Local preview, not a backend create request.
  const content = {
    abstractSiteContentType: "SiteContentTableWithValues",
    header,
    dataType,
    data,
  };

  return mapBackendDisplayContentV2(content).kind === "table"
    ? content
    : null;
}

export function readTableDraftV2(
  value: unknown,
): TableDraft | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const original = value as Record<string, unknown>;

  if (
    original.abstractSiteContentType !== "SiteContentTableWithValues"
  ) {
    return null;
  }

  const { header, dataType, data } = original;

  if (
    !Array.isArray(header) ||
    !Array.isArray(dataType) ||
    !Array.isArray(data) ||
    header.length !== dataType.length ||
    header.some(name => typeof name !== "string") ||
    dataType.some(type => !TABLE_VALUE_TYPES.includes(type)) ||
    data.some(row =>
      !Array.isArray(row) ||
      row.length !== header.length ||
      row.some(cell => typeof cell !== "string")
    )
  ) {
    return null;
  }

  const draft: TableDraft = {
    columns: header.map((name, index) => ({
      id: index + 1,
      name,
      type: dataType[index] as TableValueType,
    })),
    rows: data.map((values, index) => ({
      id: index + 1,
      values: [...values],
    })),
  };

  return buildTableDraftV2(draft) ? draft : null;
}
