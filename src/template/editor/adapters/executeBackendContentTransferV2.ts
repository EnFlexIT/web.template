import type {
  UpdateContentAssignmentRequest,
} from "@/api/implementation/Dynamic-Content-Api-V2";

import type {
  BackendOrderEntry,
} from "./executeBackendContentOrderSaveV2";

export type ContentTransferMode = "move" | "assign";

export interface ExecuteBackendContentTransferParams {
  mode: ContentTransferMode;
  sourceMenuId: number;
  targetMenuId: number;
  elementId: number;
  position: number;

  originalSource: readonly BackendOrderEntry[];
  originalTarget: readonly BackendOrderEntry[];

  load: (menuId: number) => Promise<BackendOrderEntry[]>;

  move: (
    request: UpdateContentAssignmentRequest,
  ) => Promise<void>;

  assign: (
    menuId: number,
    elementId: number,
    position: number,
  ) => Promise<void>;

  isCurrent: () => boolean;
}

export interface BackendContentTransferResult {
  source: BackendOrderEntry[];
  target: BackendOrderEntry[];
}

export class BackendContentTransferError extends Error {
  constructor(
    message: string,
    public readonly attemptedWrite: boolean,
  ) {
    super(message);
    this.name = "BackendContentTransferError";
  }
}

function validId(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function normalize(
  entries: readonly BackendOrderEntry[],
): BackendOrderEntry[] {
  if (!Array.isArray(entries)) {
    throw new Error("Invalid content inventory");
  }

  const ids = new Set<number>();

  for (const entry of entries) {
    if (
      !entry ||
      !validId(entry.backendContentId) ||
      !validId(entry.position) ||
      ids.has(entry.backendContentId)
    ) {
      throw new Error("Invalid or duplicate content inventory");
    }

    ids.add(entry.backendContentId);
  }

  const ordered = entries
    .map(entry => ({
      backendContentId: entry.backendContentId,
      position: entry.position,
    }))
    .sort((a, b) => a.position - b.position);

  if (
    ordered.some(
      (entry, index) => entry.position !== index + 1,
    )
  ) {
    throw new Error("Invalid content positions");
  }

  return ordered;
}

function equalInventory(
  first: readonly BackendOrderEntry[],
  second: readonly BackendOrderEntry[],
): boolean {
  return (
    first.length === second.length &&
    first.every((entry, index) =>
      entry.backendContentId === second[index].backendContentId &&
      entry.position === second[index].position,
    )
  );
}

function reposition(
  ids: readonly number[],
): BackendOrderEntry[] {
  return ids.map((backendContentId, index) => ({
    backendContentId,
    position: index + 1,
  }));
}

/**
 * Executes one checked cross-menu assignment operation.
 *
 * Move removes the original assignment.
 * Assign preserves the original assignment.
 *
 * Never retries or compensates an uncertain backend write.
 * Not a replacement for atomic backend concurrency controls.
 */
export async function executeBackendContentTransferV2({
  mode,
  sourceMenuId,
  targetMenuId,
  elementId,
  position,
  originalSource,
  originalTarget,
  load,
  move,
  assign,
  isCurrent,
}: ExecuteBackendContentTransferParams):
  Promise<BackendContentTransferResult> {

  let attemptedWrite = false;

  function checkCurrent(): void {
    if (!isCurrent()) {
      throw new Error("Content transfer session changed");
    }
  }

  async function checkedLoad(
    menuId: number,
  ): Promise<BackendOrderEntry[]> {
    checkCurrent();

    const entries = await load(menuId);

    checkCurrent();

    return normalize(entries);
  }

  try {
    checkCurrent();

    if (
      (mode !== "move" && mode !== "assign") ||
      !validId(sourceMenuId) ||
      !validId(targetMenuId) ||
      !validId(elementId) ||
      !validId(position) ||
      sourceMenuId === targetMenuId
    ) {
      throw new Error("Invalid content transfer request");
    }

    // Capture independent snapshots before the first await.
    const sourceSnapshot = normalize(originalSource);
    const targetSnapshot = normalize(originalTarget);

    const source = await checkedLoad(sourceMenuId);
    const target = await checkedLoad(targetMenuId);

    if (
      !equalInventory(source, sourceSnapshot) ||
      !equalInventory(target, targetSnapshot)
    ) {
      throw new Error("Content inventory changed before transfer");
    }

    const sourceIds = source.map(
      entry => entry.backendContentId,
    );

    const targetIds = target.map(
      entry => entry.backendContentId,
    );

    if (!sourceIds.includes(elementId)) {
      throw new Error("Source content assignment not found");
    }

    if (targetIds.includes(elementId)) {
      throw new Error("Content already assigned to target");
    }

    if (position > targetIds.length + 1) {
      throw new Error("Invalid target content position");
    }

    const expectedSource = mode === "move"
      ? reposition(
          sourceIds.filter(id => id !== elementId),
        )
      : source;

    const expectedTargetIds = [...targetIds];

    expectedTargetIds.splice(position - 1, 0, elementId);

    const expectedTarget = reposition(expectedTargetIds);

    checkCurrent();

    attemptedWrite = true;

    if (mode === "move") {
      await move({
        elementId,
        sourceMenuId,
        targetMenuId,
        position,
      });
    } else {
      await assign(
        targetMenuId,
        elementId,
        position,
      );
    }

    checkCurrent();

    const verifiedSource = await checkedLoad(sourceMenuId);
    const verifiedTarget = await checkedLoad(targetMenuId);

    if (
      !equalInventory(verifiedSource, expectedSource) ||
      !equalInventory(verifiedTarget, expectedTarget)
    ) {
      throw new Error("Content transfer verification failed");
    }

    checkCurrent();

    return {
      source: verifiedSource,
      target: verifiedTarget,
    };
  } catch (error) {
    throw new BackendContentTransferError(
      error instanceof Error
        ? error.message
        : "Content transfer failed",
      attemptedWrite,
    );
  }
}
