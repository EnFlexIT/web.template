import type {
  UpdateContentElementRequest,
} from "@/api/implementation/Dynamic-Content-Api-V2";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  buildBackendStructuredUpdateRequestV2,
  type BackendStructuredUpdateParamsV2,
} from "./buildBackendChartUpdateRequestV2";

import {
  selectBackendContentWriteContext,
  updateBackendContentElementFromStore,
} from "./updateBackendContentElementFromStore";

// Requires verification against the real backend contract.
import {
  canTestStructuredWriteV2,
  canTestStructuredWriteTargetV2,
} from "./structuredContentWritePolicyV2";

import {
  loadBackendMenuContentFromStore,
} from "./loadBackendMenuContentFromStore";

// General production rollout remains disabled.
export const STRUCTURED_CONTENT_UPDATES_ENABLED = false;

export function canUpdateStructuredChartLocallyV2(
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

export function canUpdateStructuredTargetLocallyV2(
  menuId: number,
  server: unknown,
): boolean {
  return canTestStructuredWriteTargetV2({
    development: __DEV__,
    menuId,
    server,
  });
}

export const canUpdateStructuredImageLocallyV2 =
  canUpdateStructuredTargetLocallyV2;

type ChartUpdateRequestV2 = {
  content: Record<string, unknown>;
};

export type ChartUpdateErrorCodeV2 =
  | "writesDisabled"
  | "invalidDraft"
  | "notAuthorized"
  | "staleSession"
  | "contentConflict"
  | "verificationFailed"
  | "requestFailed";

export class ChartUpdateErrorV2 extends Error {
  constructor(
    public readonly code: ChartUpdateErrorCodeV2,
    public readonly writeAttempted: boolean,
  ) {
    super(code);
    this.name = "ChartUpdateErrorV2";
  }
}

export interface ChartUpdateClientV2 {
  read: (elementId: number) => Promise<unknown>;

  update: (
    elementId: number,
    request: ChartUpdateRequestV2,
    isCurrent: () => boolean,
    onWriteStarted: () => void,
  ) => Promise<void>;
}

interface ExecuteChartUpdateParamsV2
  extends BackendStructuredUpdateParamsV2 {
  client: ChartUpdateClientV2;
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

function jsonSnapshot(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

/**
 * JSON equality independent of object property order.
 * Array order remains significant.
 */
function equalJson(
  left: unknown,
  right: unknown,
): boolean {
  if (left === right) return true;

  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) =>
        equalJson(value, right[index]),
      )
    );
  }

  if (!isRecord(left) || !isRecord(right)) {
    return false;
  }

  const keys = Object.keys(left);

  return (
    keys.length === Object.keys(right).length &&
    keys.every(key =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      equalJson(left[key], right[key]),
    )
  );
}

/**
 * Verifies all submitted fields, allowing additional
 * server-generated metadata.
 */
function containsExpected(
  actual: unknown,
  expected: unknown,
): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((value, index) =>
        containsExpected(actual[index], value),
      )
    );
  }

  if (isRecord(expected)) {
    return (
      isRecord(actual) &&
      Object.keys(expected).every(key =>
        Object.prototype.hasOwnProperty.call(actual, key) &&
        containsExpected(actual[key], expected[key]),
      )
    );
  }

  return actual === expected;
}

/**
 * Executes one update with an injected client.
 *
 * No automatic retries.
 * No automatic rollback writes.
 * Conflict detection before PUT.
 * Mandatory readback after PUT.
 */
export async function executeBackendChartUpdateV2({
  elementId,
  original,
  draft,
  client,
  isCurrentAndWritable,
  onWriteStarted,
}: ExecuteChartUpdateParamsV2): Promise<void> {
  let writeAttempted = false;

  function fail(code: ChartUpdateErrorCodeV2): never {
    throw new ChartUpdateErrorV2(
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

    const originalSnapshot = jsonSnapshot(original);

    const prepared =
      buildBackendStructuredUpdateRequestV2({
        elementId,
        original: originalSnapshot,
        draft,
      });

    if (!prepared.ok) {
      fail("invalidDraft");
    }

    const request = prepared.request;

    const expected = jsonSnapshot(request.content);

    checkSession();

    const latest = await client.read(elementId);

    checkSession();

    if (
      !equalJson(
        jsonSnapshot(latest),
        originalSnapshot,
      )
    ) {
      fail("contentConflict");
    }

    // Avoid unnecessary writes when nothing changed.
    if (equalJson(expected, originalSnapshot)) {
      return;
    }

    let writeStarted = false;

    const markWriteStarted = () => {
      if (writeStarted) {
        fail("requestFailed");
      }

      checkSession();

      onWriteStarted?.();

      checkSession();

      writeStarted = true;
      writeAttempted = true;
    };

    await client.update(
      elementId,
      request,
      isCurrentAndWritable,
      markWriteStarted,
    );

    checkSession();

    if (!writeStarted) {
      fail("verificationFailed");
    }

    const saved = await client.read(elementId);

    checkSession();

    if (
      !isRecord(saved) ||
      saved.uniqueContentId !== elementId ||
      !containsExpected(saved, expected)
    ) {
      fail("verificationFailed");
    }
  } catch (error) {
    if (error instanceof ChartUpdateErrorV2) {
      throw error;
    }

    throw new ChartUpdateErrorV2(
      "requestFailed",
      writeAttempted,
    );
  }
}

export interface SaveBackendChartParamsV2
  extends BackendStructuredUpdateParamsV2 {
  menuId?: number;
  getState: () => TemplateRootState;
  isCurrent: () => boolean;
  onWriteStarted?: () => void;
}

/**
 * Production connection to the existing Redux-backed API.
 *
 * Remains disabled until backend PUT semantics are confirmed.
 */
export async function saveBackendChartWithConflictCheckV2({
  menuId,
  elementId,
  original,
  draft,
  getState,
  isCurrent,
  onWriteStarted,
}: SaveBackendChartParamsV2): Promise<void> {
  const isLocalStructured = !("chartType" in draft);

  if (
    !__DEV__ ||
    typeof menuId !== "number" ||
    (
      isLocalStructured
        ? (!Number.isSafeInteger(menuId) || menuId <= 0)
        : (
          (!Number.isSafeInteger(menuId) || menuId <= 0) ||
          (
            draft.chartType !== "PieChart" &&
      draft.chartType !== "BarChart" &&
      draft.chartType !== "LineChart" &&
      draft.chartType !== "TimeSeriesChart" &&
      draft.chartType !== "ScatterPlot"
          )
        )
    )
  ) {
    throw new ChartUpdateErrorV2(
      "writesDisabled",
      false,
    );
  }

  const initialState = getState();

  if (
    !(isLocalStructured
      ? canUpdateStructuredImageLocallyV2(
          menuId, initialState.api.ip,
        )
      : canUpdateStructuredChartLocallyV2(
          menuId, initialState.api.ip, draft.chartType,
        ))
  ) {
    throw new ChartUpdateErrorV2(
      "writesDisabled",
      false,
    );
  }

  const initial = {
    ...selectBackendContentWriteContext(initialState),
  };

  const client =
    initialState.api.dynamic_content_api_v2.defaultApi;

  const canContinue = () => {
    const state = getState();

    const current =
      selectBackendContentWriteContext(state);

    return (
      isCurrent() &&
      (isLocalStructured
        ? canUpdateStructuredImageLocallyV2(menuId, current.server)
        : canUpdateStructuredChartLocallyV2(
            menuId, current.server, draft.chartType,
          )) &&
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

  if (!canContinue()) {
    throw new ChartUpdateErrorV2(
      "notAuthorized",
      false,
    );
  }

  let entries: Awaited<
    ReturnType<typeof loadBackendMenuContentFromStore>
  >;

  try {
    entries = await loadBackendMenuContentFromStore({
      menuId,
      getState,
    });
  } catch {
    throw new ChartUpdateErrorV2(
      "requestFailed",
      false,
    );
  }

  if (!canContinue()) {
    throw new ChartUpdateErrorV2(
      "staleSession",
      false,
    );
  }

  if (
    entries.filter(
      entry => entry.backendContentId === elementId,
    ).length !== 1
  ) {
    throw new ChartUpdateErrorV2(
      "contentConflict",
      false,
    );
  }

  return executeBackendChartUpdateV2({
    elementId,
    original,
    draft,
    isCurrentAndWritable: canContinue,
    ...(onWriteStarted ? { onWriteStarted } : {}),
    client: {
      read: async id => {
        const response =
          await client.getContentElement(id);

        return response.data;
      },

      update: async (
        id,
        request,
        operationCurrent,
        markWriteStarted,
      ) => {
        // API boundary remains disabled pending contract review.
        await updateBackendContentElementFromStore({
          elementId: id,
          request:
            request as unknown as UpdateContentElementRequest,
          getState,
          isCurrent: operationCurrent,
          onWriteStarted: markWriteStarted,
        });
      },
    },
  });
}