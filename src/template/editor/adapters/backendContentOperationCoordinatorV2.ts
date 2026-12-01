export type BackendContentOperationKind =
  | "update"
  | "create"
  | "reorder"
  | "remove"
  | "move"
  | "assign";

export type BackendContentOperationOutcome =
  | "aborted"
  | "verified"
  | "uncertain";

export interface BackendContentOperationRequest {
  scope: string;
  kind: BackendContentOperationKind;
  menuIds: readonly number[];
}

export interface BackendContentOperationToken {
  readonly id: symbol;
}

export interface BackendContentOperationStatus {
  readonly scope: string;
  readonly kind: BackendContentOperationKind;
  readonly menuIds: readonly number[];
  readonly phase: "running" | "uncertain";
}

interface ActiveOperation {
  token: BackendContentOperationToken;
  status: BackendContentOperationStatus;
  writeStarted: boolean;
}

const operationKinds: readonly BackendContentOperationKind[] = [
  "update",
  "create",
  "reorder",
  "remove",
  "move",
  "assign",
];

/**
 * In-memory coordination for backend content mutations.
 *
 * Does not perform API calls, persist data or grant authorization.
 * Does not replace backend transactions or concurrency controls.
 */
export class BackendContentOperationCoordinatorV2 {
  private active: ActiveOperation | null = null;

  begin(
    request: BackendContentOperationRequest,
  ): BackendContentOperationToken | null {
    if (this.active !== null) {
      return null;
    }

    if (
      typeof request.scope !== "string" ||
      !request.scope.trim() ||
      !operationKinds.includes(request.kind) ||
      !Array.isArray(request.menuIds) ||
      request.menuIds.length === 0 ||
      request.menuIds.some(id =>
        !Number.isSafeInteger(id) || id <= 0
      ) ||
      new Set(request.menuIds).size !== request.menuIds.length
    ) {
      return null;
    }

    const crossMenu =
      request.kind === "move" ||
      request.kind === "assign";

    if (
      request.menuIds.length !== (crossMenu ? 2 : 1)
    ) {
      return null;
    }

    const token = Object.freeze({
      id: Symbol("backend-content-operation"),
    });

    this.active = {
      token,
      writeStarted: false,
      status: {
        scope: request.scope,
        kind: request.kind,
        menuIds: [...request.menuIds],
        phase: "running",
      },
    };

    return token;
  }

  isOwner(
    token: BackendContentOperationToken,
    scope: string,
  ): boolean {
    return (
      this.active !== null &&
      this.active.token === token &&
      this.active.status.scope === scope &&
      this.active.status.phase === "running"
    );
  }

  /**
   * Records a potential write before the request is initiated.
   * Repeated calls are valid for sequential reorder writes.
   */
  markWriteStarted(
    token: BackendContentOperationToken,
    scope: string,
  ): boolean {
    const active = this.active;

    if (
      active === null ||
      !this.isOwner(token, scope)
    ) {
      return false;
    }

    active.writeStarted = true;

    return true;
  }

  finish(
    token: BackendContentOperationToken,
    outcome: BackendContentOperationOutcome,
  ): boolean {
    if (
      this.active === null ||
      this.active.token !== token ||
      this.active.status.phase !== "running"
    ) {
      return false;
    }

    const effectiveOutcome =
      outcome === "aborted" && this.active.writeStarted
        ? "uncertain"
        : outcome;

    switch (effectiveOutcome) {
      case "aborted":
      case "verified":
        this.active = null;
        return true;

      case "uncertain":
        this.active = {
          token,
          writeStarted: this.active.writeStarted,
          status: {
            ...this.active.status,
            phase: "uncertain",
          },
        };

        return true;

      default:
        return false;
    }
  }

  getStatus(): BackendContentOperationStatus | null {
    if (this.active === null) {
      return null;
    }

    return {
      ...this.active.status,
      menuIds: [...this.active.status.menuIds],
    };
  }

  isBlocked(): boolean {
    return this.active !== null;
  }
}
