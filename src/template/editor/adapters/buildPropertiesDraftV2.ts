import {
  mapBackendDisplayContentV2,
} from "./mapBackendDisplayContentV2";

import {
  normalizeTableDraftValue,
  TABLE_VALUE_TYPES,
  type TableValueType,
} from "./buildTableDraftV2";

export interface PropertyDraftEntry {
  id: number;
  key: string;
  value: string;
  valueType: TableValueType;
}

export interface PropertiesDraft {
  entries: PropertyDraftEntry[];
}

export const MAX_PROPERTY_ENTRIES = 100;
export const MAX_PROPERTY_KEY_LENGTH = 200;

export function createPropertiesDraftV2(): PropertiesDraft {
  return {
    entries: [
      {
        id: 1,
        key: "System",
        value: "Agent.Workbench",
        valueType: "STRING",
      },
      {
        id: 2,
        key: "Power (kW)",
        value: "1250.5",
        valueType: "DOUBLE",
      },
      {
        id: 3,
        key: "Connections",
        value: "12",
        valueType: "INTEGER",
      },
      {
        id: 4,
        key: "Meter reading",
        value: "125000",
        valueType: "LONG",
      },
      {
        id: 5,
        key: "Active",
        value: "true",
        valueType: "BOOLEAN",
      },
    ],
  };
}

export function buildPropertiesDraftV2(
  draft: PropertiesDraft,
) {
  if (
    draft.entries.length > MAX_PROPERTY_ENTRIES
  ) {
    return null;
  }

  const ids = new Set<number>();
  const keys = new Set<string>();

  const propertyEntries: {
    key: string;
    value: string;
    valueType: TableValueType;
  }[] = [];

  for (const entry of draft.entries) {
    if (
      !Number.isSafeInteger(entry.id) ||
      entry.id <= 0 ||
      ids.has(entry.id)
    ) {
      return null;
    }

    ids.add(entry.id);

    const key = entry.key.trim();

    if (
      !key ||
      key.length > MAX_PROPERTY_KEY_LENGTH ||
      keys.has(key) ||
      !TABLE_VALUE_TYPES.includes(entry.valueType)
    ) {
      return null;
    }

    keys.add(key);

    const value = normalizeTableDraftValue(
      entry.value,
      entry.valueType,
    );

    if (value === null) return null;

    propertyEntries.push({
      key,
      value,
      valueType: entry.valueType,
    });
  }

  // Local preview only.
  const content = {
    abstractSiteContentType: "SiteContentProperties",
    propertyEntries,
  };

  return mapBackendDisplayContentV2(content).kind
    === "properties"
      ? content
      : null;
}

export function readPropertiesDraftV2(
  value: unknown,
): PropertiesDraft | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const original = value as Record<string, unknown>;

  if (
    original.abstractSiteContentType !== "SiteContentProperties" ||
    !Array.isArray(original.propertyEntries) ||
    original.propertyEntries.length > MAX_PROPERTY_ENTRIES
  ) {
    return null;
  }

  const entries: PropertyDraftEntry[] = [];

  for (const entry of original.propertyEntries) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.key !== "string" ||
      typeof entry.value !== "string" ||
      !TABLE_VALUE_TYPES.includes(entry.valueType)
    ) {
      return null;
    }

    entries.push({
      id: entries.length + 1,
      key: entry.key,
      value: entry.value,
      valueType: entry.valueType,
    });
  }

  const draft = { entries };

  return buildPropertiesDraftV2(draft) ? draft : null;
}
