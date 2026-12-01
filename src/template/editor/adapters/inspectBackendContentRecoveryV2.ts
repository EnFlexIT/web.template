import type {
  BackendContentOperationStatus,
} from "./backendContentOperationCoordinatorV2";

export interface RecoveryInventoryEntryV2 {
  readonly backendContentId: number;
  readonly position: number;
}

export interface RecoveryMenuSnapshotV2 {
  readonly menuId: number;
  readonly entries: readonly RecoveryInventoryEntryV2[];
}

export interface BackendContentRecoverySnapshotV2 {
  readonly scope: string;
  readonly kind: BackendContentOperationStatus["kind"];
  readonly menus: readonly RecoveryMenuSnapshotV2[];
}

export interface InspectBackendContentRecoveryParamsV2 {
  status: BackendContentOperationStatus;
  currentScope: string;

  load: (
    menuId: number,
  ) => Promise<readonly RecoveryInventoryEntryV2[]>;

  isCurrent: () => boolean;
}

function isPositiveId(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function validateInventory(
  entries: readonly RecoveryInventoryEntryV2[],
): RecoveryInventoryEntryV2[] {
  if (
    !Array.isArray(entries) ||
    entries.some(entry =>
      !entry ||
      !isPositiveId(entry.backendContentId) ||
      !Number.isSafeInteger(entry.position) ||
      entry.position < 0
    )
  ) {
    throw new Error("Invalid recovery inventory");
  }

  const ids = entries.map(
    entry => entry.backendContentId,
  );

  const positions = entries.map(
    entry => entry.position,
  );

  if (
    new Set(ids).size !== entries.length ||
    new Set(positions).size !== entries.length
  ) {
    throw new Error("Duplicate recovery inventory entries");
  }

  const sorted = entries
    .map(entry => ({
      backendContentId: entry.backendContentId,
      position: entry.position,
    }))
    .sort((a, b) => a.position - b.position);

  if (sorted.length > 0) {
    const first = sorted[0].position;

    if (
      (first !== 0 && first !== 1) ||
      sorted.some(
        (entry, index) =>
          entry.position !== first + index,
      )
    ) {
      throw new Error("Invalid recovery inventory positions");
    }
  }

  return sorted;
}

/**
 * Read-only inspection of an uncertain content operation.
 *
 * Never performs a mutation or releases an operation lock.
 * A successful inspection is not proof that a previous
 * request cannot still be processed by the backend.
 */
export async function inspectBackendContentRecoveryV2({
  status,
  currentScope,
  load,
  isCurrent,
}: InspectBackendContentRecoveryParamsV2):
  Promise<BackendContentRecoverySnapshotV2> {

  const scope = status.scope;
  const kind = status.kind;

  if (
    status.phase !== "uncertain" ||
    typeof scope !== "string" ||
    !scope.trim() ||
    scope !== currentScope ||
    ![
      "update",
      "create",
      "reorder",
      "remove",
      "move",
      "assign",
    ].includes(kind) ||
    !Array.isArray(status.menuIds)
  ) {
    throw new Error("Recovery operation is not eligible");
  }

  const menuIds = [...status.menuIds];

  const crossMenu =
    kind === "move" || kind === "assign";

  if (
    menuIds.length !== (crossMenu ? 2 : 1) ||
    menuIds.some(id => !isPositiveId(id)) ||
    new Set(menuIds).size !== menuIds.length
  ) {
    throw new Error("Invalid recovery menu scope");
  }

  const ensureCurrent = () => {
    if (!isCurrent()) {
      throw new Error("Recovery session is stale");
    }
  };

  ensureCurrent();

  const menus: RecoveryMenuSnapshotV2[] = [];

  for (const menuId of menuIds) {
    ensureCurrent();

    const loaded = await load(menuId);

    ensureCurrent();

    menus.push({
      menuId,
      entries: validateInventory(loaded),
    });
  }

  ensureCurrent();

  return {
    scope,
    kind,
    menus,
  };
}
