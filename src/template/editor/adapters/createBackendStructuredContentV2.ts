import type {
  CreateContentRequest,
} from "@/api/implementation/Dynamic-Content-Api-V2";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  buildStructuredContentCreateRequestV2,
  type StructuredContentCreateRequestV2,
  type StructuredContentCreateParamsV2,
} from "./buildStructuredContentCreateRequestV2";

import {
  selectBackendContentWriteContext,
} from "./updateBackendContentElementFromStore";

import {
  loadBackendMenuContentFromStore,
} from "./loadBackendMenuContentFromStore";

// Keep disabled until the backend contract is verified.
import {
  canTestStructuredWriteV2,
  canTestStructuredWriteTargetV2,
} from "./structuredContentWritePolicyV2";

// General production rollout remains disabled.
export const STRUCTURED_CONTENT_WRITES_ENABLED = false;

export function canCreateStructuredContentLocallyV2(
  menuId: number,
  server: unknown,
  chartType: unknown,
): boolean {
  return canTestStructuredWriteV2({
    development: __DEV__,
    server,
    menuId,
    contentType: "SiteContentChart",
    chartType,
  });
}

export function canCreateStructuredTargetLocallyV2(
  menuId: number,
  server: unknown,
): boolean {
  return canTestStructuredWriteTargetV2({
    development: __DEV__,
    server,
    menuId,
  });
}

export const canCreateImageLocallyV2 =
  canCreateStructuredTargetLocallyV2;

function canCreateStructuredInputLocallyV2(
  menuId: number,
  server: unknown,
  input: StructuredContentCreateParamsV2["input"],
): boolean {
  if (input.kind === "chart") {
    return canCreateStructuredContentLocallyV2(
      menuId, server, input.draft.chartType,
    );
  }

  return (input.kind === "image" || input.kind === "table" || input.kind === "properties") &&
    canCreateStructuredTargetLocallyV2(menuId, server);
}

export interface StructuredMenuEntryV2 {
  backendContentId: number;
  position: number;
}

export interface StructuredCreateClientV2 {
  create: (
    request: StructuredContentCreateRequestV2,
  ) => Promise<unknown>;

  read: (
    elementId: number,
  ) => Promise<unknown>;

  loadMenu: (
    menuId: number,
  ) => Promise<readonly StructuredMenuEntryV2[]>;
}

export type StructuredCreateErrorCodeV2 =
  | "writesDisabled"
  | "invalidDraft"
  | "notAuthorized"
  | "staleSession"
  | "menuConflict"
  | "invalidResponse"
  | "verificationFailed"
  | "requestFailed";

export class StructuredCreateErrorV2 extends Error {
  constructor(
    public readonly code: StructuredCreateErrorCodeV2,
    public readonly writeAttempted: boolean,
  ) {
    super(code);
    this.name = "StructuredCreateErrorV2";
  }
}

interface ExecuteStructuredCreateParamsV2
  extends StructuredContentCreateParamsV2 {
  client: StructuredCreateClientV2;
  isCurrentAndWritable: () => boolean;
  onWriteStarted?: () => void;
}

function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isValidId(
  value: unknown,
): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0
  );
}

/**
 * Compares every submitted property.
 * Allows additional server-generated metadata.
 * Array order and values must match exactly.
 */
function matchesSubmittedContent(
  actual: unknown,
  expected: unknown,
): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((value, index) =>
        matchesSubmittedContent(actual[index], value),
      )
    );
  }

  if (isRecord(expected)) {
    return (
      isRecord(actual) &&
      Object.keys(expected).every(key =>
        Object.prototype.hasOwnProperty.call(actual, key) &&
        matchesSubmittedContent(actual[key], expected[key]),
      )
    );
  }

  return actual === expected;
}

function orderedMenuEntries(
  entries: readonly StructuredMenuEntryV2[],
): StructuredMenuEntryV2[] | null {
  const ordered = [...entries].sort(
    (a, b) => a.position - b.position,
  );

  const ids = new Set<number>();

  for (let index = 0; index < ordered.length; index++) {
    const entry = ordered[index];

    if (
      !isValidId(entry.backendContentId) ||
      entry.position !== index + 1 ||
      ids.has(entry.backendContentId)
    ) {
      return null;
    }

    ids.add(entry.backendContentId);
  }

  return ordered.map(entry => ({ ...entry }));
}

/**
 * Executes a single create operation using an injected client.
 *
 * Append-only creation.
 * No automatic retries or rollback writes.
 * A failed response after POST may represent an uncertain save.
 */
export async function executeStructuredContentCreateV2({
  menuId,
  position,
  input,
  client,
  isCurrentAndWritable,
  onWriteStarted,
}: ExecuteStructuredCreateParamsV2): Promise<number> {
  let writeAttempted = false;

  function fail(code: StructuredCreateErrorCodeV2): never {
    throw new StructuredCreateErrorV2(
      code,
      writeAttempted,
    );
  }

  function checkSession() {
    if (!isCurrentAndWritable()) {
      fail("staleSession");
    }
  }

  try {
    if (!isCurrentAndWritable()) {
      fail("notAuthorized");
    }

    const prepared =
      buildStructuredContentCreateRequestV2({
        menuId,
        position,
        input,
      });

    if (!prepared.ok) {
      fail("invalidDraft");
    }

    const request = prepared.request;

    checkSession();

    const before = orderedMenuEntries(
      await client.loadMenu(menuId),
    );

    checkSession();

    if (!before || position !== before.length + 1) {
      fail("menuConflict");
    }

    // Preserve a separate expected snapshot.
    const expected = JSON.parse(
      JSON.stringify(request.content),
    ) as unknown;

    onWriteStarted?.();

    checkSession();

    writeAttempted = true;

    const response = await client.create(request);

    checkSession();

    if (
      !isRecord(response) ||
      !isValidId(response.elementId)
    ) {
      fail("invalidResponse");
    }

    const elementId = response.elementId;

    if (
      before.some(
        entry => entry.backendContentId === elementId,
      )
    ) {
      fail("invalidResponse");
    }

    const saved = await client.read(elementId);

    checkSession();

    if (
      !isRecord(saved) ||
      saved.uniqueContentId !== elementId ||
      !matchesSubmittedContent(saved, expected)
    ) {
      fail("verificationFailed");
    }

    const after = orderedMenuEntries(
      await client.loadMenu(menuId),
    );

    checkSession();

    if (
      !after ||
      after.length !== before.length + 1 ||
      after[position - 1]?.backendContentId !== elementId ||
      before.some(
        (entry, index) =>
          after[index]?.backendContentId !==
            entry.backendContentId ||
          after[index]?.position !== entry.position,
      )
    ) {
      fail("verificationFailed");
    }

    return elementId;
  } catch (error) {
    if (error instanceof StructuredCreateErrorV2) {
      throw error;
    }

    throw new StructuredCreateErrorV2(
      "requestFailed",
      writeAttempted,
    );
  }
}

export interface CreateBackendStructuredParamsV2
  extends StructuredContentCreateParamsV2 {
  getState: () => TemplateRootState;
  isCurrent: () => boolean;
  onWriteStarted?: () => void;
}

/**
 * Connects the executor to the existing Redux-backed V2 API.
 *
 * Live writes are deliberately disabled.
 */
export async function createBackendStructuredContentV2({
  menuId,
  position,
  input,
  getState,
  isCurrent,
  onWriteStarted,
}: CreateBackendStructuredParamsV2): Promise<number> {
  // Reject unsupported writes before accessing Redux state.
  if (
    (input.kind === "image" || input.kind === "table" || input.kind === "properties")
      ? (!__DEV__ || !Number.isSafeInteger(menuId) || menuId <= 0)
      : (!__DEV__ ||
    (!Number.isSafeInteger(menuId) || menuId <= 0) ||
    input.kind !== "chart" ||
    (
      input.draft.chartType !== "PieChart" &&
      input.draft.chartType !== "BarChart" &&
      input.draft.chartType !== "LineChart" &&
      input.draft.chartType !== "TimeSeriesChart" &&
      input.draft.chartType !== "ScatterPlot"
    ))
  ) {
    throw new StructuredCreateErrorV2("writesDisabled", false);
  }

  const initialState = getState();

  if (!canCreateStructuredInputLocallyV2(
    menuId,
    initialState?.api?.ip,
    input,
  )) {
    throw new StructuredCreateErrorV2("writesDisabled", false);
  }

  const initial =
    selectBackendContentWriteContext(initialState);

  const client =
    initialState.api.dynamic_content_api_v2.defaultApi;

  const isCurrentAndWritable = () => {
    const state = getState();

    if (!state?.api) {
      return false;
    }

    const current =
      selectBackendContentWriteContext(state);

    return (
      isCurrent() &&
      canCreateStructuredInputLocallyV2(
        menuId,
        current.server,
        input,
      ) &&
      current.isLoggedIn &&
      current.canEdit &&
      !current.isLoggingOut &&
      !current.isSwitchingServer &&
      !!current.server?.trim() &&
      current.server === initial.server &&
      Number.isSafeInteger(current.authGeneration) &&
      current.authGeneration === initial.authGeneration &&
      current.client === initial.client &&
      current.client === client &&
      state.api.dynamic_content_api_v2.defaultApi === client
    );
  };

  return executeStructuredContentCreateV2({
    menuId,
    position,
    input,
    isCurrentAndWritable,
    ...(onWriteStarted ? { onWriteStarted } : {}),
    client: {
      create: async request => {
        // Generated API currently requires a persistent ID
        // even for creation. This boundary is disabled until
        // the ID-free create payload is confirmed by backend.
        const response =
          await client.createContentElement(
            request as unknown as CreateContentRequest,
          );

        return response.data;
      },

      read: async elementId => {
        const response =
          await client.getContentElement(elementId);

        return response.data;
      },

      loadMenu: async id => {
        const entries =
          await loadBackendMenuContentFromStore({
            menuId: id,
            getState,
          });

        return entries.map(entry => ({
          backendContentId: entry.backendContentId,
          position: entry.position,
        }));
      },
    },
  });
}