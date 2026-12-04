import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useAppSelector } from "@/template/state/store/useAppSelector";

import {
  BackendContentOperationCoordinatorV2,
  type BackendContentOperationKind,
  type BackendContentOperationToken,
  type BackendContentOperationOutcome,
} from "../adapters/backendContentOperationCoordinatorV2";

import {
  inspectBackendContentRecoveryV2,
  type BackendContentRecoverySnapshotV2,
  type RecoveryInventoryEntryV2,
} from "../adapters/inspectBackendContentRecoveryV2";

export interface BackendRecoveryAccessV2 {
  readonly load: (
    menuId: number,
  ) => Promise<readonly RecoveryInventoryEntryV2[]>;

  readonly isAuthorized: () => boolean;
}

type OperationPhase = "idle" | "running" | "uncertain";

type OperationContext = {
  phase: OperationPhase;
  available: boolean;
  beginOperation: (
    kind: BackendContentOperationKind,
    menuIds: readonly number[],
  ) => BackendContentOperationToken | null;
  isOperationOwner: (
    token: BackendContentOperationToken,
  ) => boolean;
  markWriteStarted: (
    token: BackendContentOperationToken,
  ) => boolean;
  finishOperation: (
    token: BackendContentOperationToken,
    outcome: BackendContentOperationOutcome,
  ) => boolean;
  isOperationBlocked: () => boolean;

  canInspectRecovery: () => boolean;

  isRecoveryRunning: () => boolean;

  inspectRecovery: (
    access: BackendRecoveryAccessV2,
  ) => Promise<BackendContentRecoverySnapshotV2>;
};

const emptyOperationContext: OperationContext = {
  phase: "idle",
  available: false,
  beginOperation: () => null,
  isOperationOwner: () => false,
  markWriteStarted: () => false,
  finishOperation: () => false,
  isOperationBlocked: () => true,

  canInspectRecovery: () => false,

  isRecoveryRunning: () => false,

  inspectRecovery: async () => {
    throw new Error("Recovery provider unavailable");
  },
};

const BackendOperationContext =
  createContext<OperationContext>(emptyOperationContext);

export function useBackendContentOperationV2(): OperationContext {
  return useContext(BackendOperationContext);
}

type LiveData = {
  scope: string;
  menuId: number;
  blocks: Record<string, string>;
  newHtml: string | null;
};

export type BackendOrderSnapshotEntry = {
  backendContentId: number;
  position: number;
};

export type BackendStructuredDraftPreviewV2 = {
  kind: "chart" | "table" | "image" | "properties";
  content: unknown | null;
  elementId?: number;
};

type LiveContext = {
  getLiveStructuredDraft?: (
    menuId: number,
  ) => BackendStructuredDraftPreviewV2 | null;

  setLiveStructuredDraft?: (
    menuId: number,
    draft: BackendStructuredDraftPreviewV2 | null,
  ) => void;
  getLiveBlockHtml: (menuId: number, elementId: number) => string | undefined;
  getLiveNewHtml: (menuId: number) => string | null;
  setLiveBlockHtml: (menuId: number, elementId: number, html: string | null) => void;
  setLiveNewHtml: (menuId: number, html: string | null) => void;
  getLiveOrder: (menuId: number) => number[] | null;
  getOriginalOrder: (menuId: number) => BackendOrderSnapshotEntry[] | null;
  setLiveOrder: (
    menuId: number,
    order: number[] | null,
    original?: BackendOrderSnapshotEntry[],
  ) => void;
  refreshVersion: number;
  requestRefresh: (menuId: number) => void;
  getSelectedBlockId: (menuId: number) => number | null;
  setSelectedBlockId: (menuId: number, elementId: number | null) => void;
  requestDesktopSelection: (menuId: number, elementId: number) => void;
  setDesktopEditorStatus: (
    menuId: number,
    elementId: number,
    dirty: boolean,
    saving: boolean,
  ) => void;
};

const emptyContext: LiveContext = {
  getLiveBlockHtml: () => undefined,
  getLiveNewHtml: () => null,
  setLiveBlockHtml: () => {},
  setLiveNewHtml: () => {},
  getLiveOrder: () => null,
  getOriginalOrder: () => null,
  setLiveOrder: () => {},
  refreshVersion: 0,
  requestRefresh: () => {},
  getSelectedBlockId: () => null,
  setSelectedBlockId: () => {},
  requestDesktopSelection: () => {},
  setDesktopEditorStatus: () => {},
};

const BackendLiveContext = createContext<LiveContext>(emptyContext);

/**
 * Ephemeral backend content preview: NEVER persists or performs API calls.
 * It is separate from the working local editor draft and scoped to the
 * logged-in server/session/menu to avoid cross-session content leakage.
 */
export function BackendContentLivePreviewProvider({
  children,
}: {
  children: ReactNode;
}) {
  const scope = useAppSelector(state => [
    state.api.ip,
    state.api.authGeneration,
    state.api.isLoggedIn,
    state.api.isLoggingOut,
    state.api.isSwitchingServer,
  ].join("|"));
  const writableScope = useAppSelector(state =>
    state.api.isLoggedIn &&
    !state.api.isLoggingOut &&
    !state.api.isSwitchingServer &&
    Boolean(state.api.ip.trim()),
  );
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const [live, setLive] = useState<LiveData | null>(null);

  const [structuredDraft, setStructuredDraft] = useState<{
    scope: string;
    menuId: number;
    draft: BackendStructuredDraftPreviewV2;
  } | null>(null);

  useLayoutEffect(() => {
    setStructuredDraft(null);
  }, [scope, writableScope]);

  const getLiveStructuredDraft = useCallback(
    (menuId: number): BackendStructuredDraftPreviewV2 | null =>
      writableScope &&
      structuredDraft?.scope === scope &&
      structuredDraft.menuId === menuId
        ? structuredDraft.draft
        : null,
    [structuredDraft, scope, writableScope],
  );

  const setLiveStructuredDraft = useCallback(
    (
      menuId: number,
      draft: BackendStructuredDraftPreviewV2 | null,
    ) => {
      if (
        !writableScope ||
        currentScope.current !== scope ||
        !Number.isSafeInteger(menuId) ||
        menuId <= 0 ||
        (
          draft?.elementId !== undefined &&
          (
            !Number.isSafeInteger(draft.elementId) ||
            draft.elementId <= 0
          )
        )
      ) {
        return;
      }

      setStructuredDraft(previous => {
        if (currentScope.current !== scope) {
          return previous;
        }

        if (draft === null) {
          return previous?.scope === scope &&
            previous.menuId === menuId
              ? null
              : previous;
        }

        if (
          previous?.scope === scope &&
          previous.menuId === menuId &&
          previous.draft.kind === draft.kind &&
          previous.draft.content === draft.content
        ) {
          return previous;
        }

        return { scope, menuId, draft };
      });
    },
    [scope, writableScope],
  );
  const [liveOrder, setLiveOrderState] = useState<{
    scope: string;
    menuId: number;
    ids: number[];
    original: BackendOrderSnapshotEntry[];
  } | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const [coordinator] = useState(
    () => new BackendContentOperationCoordinatorV2(),
  );

  const [operationPhase, setOperationPhase] =
    useState<OperationPhase>("idle");

  const recoveryInFlight = useRef(false);

  const recoveryMounted = useRef(false);

  const recoverySession = useRef({
    scope,
    writableScope,
    revision: 0,
  });

  useLayoutEffect(() => {
    recoveryMounted.current = true;

    return () => {
      recoveryMounted.current = false;
      recoverySession.current.revision += 1;
    };
  }, []);

  useLayoutEffect(() => {
    recoverySession.current = {
      scope,
      writableScope,
      revision: recoverySession.current.revision + 1,
    };
  }, [scope, writableScope]);

  const canInspectRecovery = useCallback(() => {
    const status = coordinator.getStatus();

    return (
      recoveryMounted.current &&
      writableScope &&
      currentScope.current === scope &&
      recoverySession.current.scope === scope &&
      recoverySession.current.writableScope &&
      status?.phase === "uncertain" &&
      status.scope === scope &&
      !recoveryInFlight.current
    );
  }, [coordinator, scope, writableScope]);

  const isRecoveryRunning = useCallback(
    () => recoveryInFlight.current,
    [],
  );

  const inspectRecovery = useCallback<
    OperationContext["inspectRecovery"]
  >(async access => {
    if (
      !canInspectRecovery() ||
      typeof access?.load !== "function" ||
      typeof access?.isAuthorized !== "function"
    ) {
      throw new Error("Recovery operation is not eligible");
    }

    const status = coordinator.getStatus();

    if (status === null) {
      throw new Error("Recovery operation is unavailable");
    }

    const load = access.load;
    const isAuthorized = access.isAuthorized;

    const revision = recoverySession.current.revision;

    recoveryInFlight.current = true;

    const isCurrent = () => {
      const current = coordinator.getStatus();

      return (
        recoveryMounted.current &&
        recoverySession.current.revision === revision &&
        recoverySession.current.scope === scope &&
        recoverySession.current.writableScope &&
        currentScope.current === scope &&
        current?.phase === "uncertain" &&
        current.scope === status.scope &&
        current.kind === status.kind &&
        current.menuIds.length === status.menuIds.length &&
        current.menuIds.every(
          (id, index) => id === status.menuIds[index],
        ) &&
        isAuthorized()
      );
    };

    try {
      return await inspectBackendContentRecoveryV2({
        status,
        currentScope: scope,
        load,
        isCurrent,
      });
    } finally {
      recoveryInFlight.current = false;
    }
  }, [coordinator, scope, canInspectRecovery]);

  const beginOperation = useCallback<
    OperationContext["beginOperation"]
  >((kind, menuIds) => {
    if (
      !writableScope ||
      currentScope.current !== scope
    ) {
      return null;
    }

    const token = coordinator.begin({
      scope,
      kind,
      menuIds,
    });

    if (token !== null) {
      setOperationPhase("running");
    }

    return token;
  }, [coordinator, scope, writableScope]);

  const isOperationOwner = useCallback<
    OperationContext["isOperationOwner"]
  >(token => (
    writableScope &&
    currentScope.current === scope &&
    coordinator.isOwner(token, scope)
  ), [coordinator, scope, writableScope]);

  const markWriteStarted = useCallback<
    OperationContext["markWriteStarted"]
  >(token => (
    writableScope &&
    currentScope.current === scope &&
    coordinator.markWriteStarted(token, scope)
  ), [coordinator, scope, writableScope]);

  const finishOperation = useCallback<
    OperationContext["finishOperation"]
  >((token, outcome) => {
    // A pending operation may settle after a session change.
    // Its original token must still be able to finalize it.
    const finished = coordinator.finish(token, outcome);

    if (finished) {
      setOperationPhase(
        coordinator.getStatus()?.phase ?? "idle",
      );
    }

    return finished;
  }, [coordinator]);

  const isOperationBlocked = useCallback(
    () =>
      !writableScope ||
      currentScope.current !== scope ||
      coordinator.isBlocked(),
    [coordinator, scope, writableScope],
  );

  const [selection, setSelection] = useState<{
    scope: string;
    menuId: number;
    elementId: number;
  } | null>(null);

  const desktopEditorStatusRef = useRef<{
    scope: string;
    menuId: number;
    elementId: number;
    dirty: boolean;
    saving: boolean;
  } | null>(null);

  const getLiveOrder = useCallback(
    (menuId: number): number[] | null =>
      writableScope &&
      liveOrder?.scope === scope &&
      liveOrder.menuId === menuId
        ? [...liveOrder.ids]
        : null,
    [liveOrder, scope, writableScope],
  );

  const getOriginalOrder = useCallback(
    (menuId: number): BackendOrderSnapshotEntry[] | null =>
      writableScope &&
      liveOrder?.scope === scope &&
      liveOrder.menuId === menuId
        ? liveOrder.original.map(entry => ({ ...entry }))
        : null,
    [liveOrder, scope, writableScope],
  );

  const setLiveOrder = useCallback(
    (menuId: number, order: number[] | null, original?: BackendOrderSnapshotEntry[]) => {
      if (
        !writableScope ||
        currentScope.current !== scope ||
        !Number.isSafeInteger(menuId) ||
        menuId <= 0
      ) {
        return;
      }

      if (
        order !== null &&
        (
          !Array.isArray(order) ||
          order.some(id => !Number.isSafeInteger(id) || id <= 0) ||
          new Set(order).size !== order.length
        )
      ) {
        return;
      }

      if (
        original !== undefined &&
        (
          !Array.isArray(original) ||
          original.some(entry =>
            !Number.isSafeInteger(entry.backendContentId) ||
            entry.backendContentId <= 0 ||
            !Number.isSafeInteger(entry.position) ||
            entry.position < 0
          ) ||
          new Set(original.map(entry => entry.backendContentId)).size !== original.length ||
          new Set(original.map(entry => entry.position)).size !== original.length ||
          (order !== null &&
            (original.length !== order.length ||
              original.some(entry => !order.includes(entry.backendContentId))))
        )
      ) {
        return;
      }

      setLiveOrderState(previous => {
        if (currentScope.current !== scope) {
          return previous;
        }

        if (order === null) {
          if (
            previous?.scope !== scope ||
            previous.menuId !== menuId
          ) {
            return previous;
          }

          return null;
        }

        const existing =
          previous?.scope === scope && previous.menuId === menuId
            ? previous
            : null;

        const baseline = existing?.original ??
          original?.map(entry => ({ ...entry })) ??
          [];

        if (
          baseline.length !== order.length ||
          baseline.some(entry => !order.includes(entry.backendContentId))
        ) {
          return previous;
        }

        return {
          scope,
          menuId,
          ids: [...order],
          original: baseline.map(entry => ({ ...entry })),
        };
      });
    },
    [scope, writableScope],
  );

  const getSelectedBlockId = useCallback(
    (menuId: number): number | null =>
      writableScope &&
      selection?.scope === scope &&
      selection.menuId === menuId
        ? selection.elementId
        : null,
    [scope, writableScope, selection],
  );

  const setSelectedBlockId = useCallback(
    (menuId: number, elementId: number | null) => {
      if (
        !writableScope ||
        currentScope.current !== scope ||
        !Number.isSafeInteger(menuId) ||
        menuId <= 0 ||
        (elementId !== null &&
          (!Number.isSafeInteger(elementId) || elementId <= 0))
      ) {
        return;
      }

      setSelection(previous => {
        if (currentScope.current !== scope) {
          return previous;
        }

        if (elementId === null) {
          return null;
        }

        if (
          previous?.scope === scope &&
          previous.menuId === menuId &&
          previous.elementId === elementId
        ) {
          return previous;
        }

        return { scope, menuId, elementId };
      });
    },
    [scope, writableScope],
  );

  const setDesktopEditorStatus = useCallback(
    (
      menuId: number,
      elementId: number,
      dirty: boolean,
      saving: boolean,
    ) => {
      if (!writableScope || currentScope.current !== scope) {
        return;
      }

      desktopEditorStatusRef.current = {
        scope,
        menuId,
        elementId,
        dirty,
        saving,
      };
    },
    [scope, writableScope],
  );

  const requestDesktopSelection = useCallback(
    (menuId: number, elementId: number) => {
      if (!writableScope || currentScope.current !== scope) {
        return;
      }

      if (
        !Number.isSafeInteger(menuId) ||
        menuId <= 0 ||
        !Number.isSafeInteger(elementId) ||
        elementId <= 0
      ) {
        return;
      }

      const status = desktopEditorStatusRef.current;

      if (
        status?.scope === scope &&
        status.menuId === menuId &&
        status.elementId !== elementId
      ) {
        if (status.saving) {
          return;
        }

        if (status.dirty) {
          if (
            typeof window === "undefined" ||
            typeof window.confirm !== "function" ||
            !window.confirm(
              "Du hast ungespeicherte Textänderungen. " +
              "Möchtest du diese verwerfen und den anderen Text auswählen?",
            )
          ) {
            return;
          }
        }
      }

      desktopEditorStatusRef.current = null;
      setSelectedBlockId(menuId, elementId);
    },
    [scope, writableScope, setSelectedBlockId],
  );

  const requestRefresh = useCallback((menuId: number) => {
    if (
      !writableScope ||
      currentScope.current !== scope ||
      !Number.isSafeInteger(menuId) ||
      menuId <= 0
    ) {
      return;
    }

    setRefreshVersion(version => version + 1);
  }, [scope, writableScope]);

  const setLiveBlockHtml = useCallback<LiveContext["setLiveBlockHtml"]>(
    (menuId, elementId, html) => {
      if (!writableScope || currentScope.current !== scope ||
          !Number.isSafeInteger(menuId) || menuId <= 0 ||
          !Number.isSafeInteger(elementId) || elementId <= 0) return;
      setLive(previous => {
        if (currentScope.current !== scope) return previous;
        if (html === null &&
            (previous?.scope !== scope || previous.menuId !== menuId ||
             !(String(elementId) in previous.blocks))) return previous;
        const base: LiveData = previous?.scope === scope && previous.menuId === menuId
          ? previous
          : { scope, menuId, blocks: {}, newHtml: null };
        const blocks = { ...base.blocks };
        if (html === null) delete blocks[String(elementId)];
        else blocks[String(elementId)] = html;
        return { ...base, blocks };
      });
    },
    [scope, writableScope],
  );

  const setLiveNewHtml = useCallback<LiveContext["setLiveNewHtml"]>(
    (menuId, html) => {
      if (!writableScope || currentScope.current !== scope ||
          !Number.isSafeInteger(menuId) || menuId <= 0) return;
      setLive(previous => {
        if (currentScope.current !== scope) return previous;
        if (html === null &&
            (previous?.scope !== scope || previous.menuId !== menuId ||
             previous.newHtml === null)) return previous;
        const base: LiveData = previous?.scope === scope && previous.menuId === menuId
          ? previous
          : { scope, menuId, blocks: {}, newHtml: null };
        return { ...base, newHtml: html };
      });
    },
    [scope, writableScope],
  );

  const getLiveBlockHtml = useCallback<LiveContext["getLiveBlockHtml"]>(
    (menuId, elementId) =>
      writableScope && live?.scope === scope && live.menuId === menuId
        ? live.blocks[String(elementId)] : undefined,
    [live, scope, writableScope],
  );
  const getLiveNewHtml = useCallback<LiveContext["getLiveNewHtml"]>(
    menuId => writableScope && live?.scope === scope && live.menuId === menuId
      ? live.newHtml : null,
    [live, scope, writableScope],
  );

  return (
    <BackendLiveContext.Provider value={{
      getLiveStructuredDraft,
      setLiveStructuredDraft,
      getLiveBlockHtml,
      getLiveNewHtml,
      setLiveBlockHtml,
      setLiveNewHtml,
      getLiveOrder,
      getOriginalOrder,
      setLiveOrder,
      refreshVersion,
      requestRefresh,
      getSelectedBlockId,
      setSelectedBlockId,
      requestDesktopSelection,
      setDesktopEditorStatus,
    }}>
      <BackendOperationContext.Provider value={{
        phase: operationPhase,
        available: writableScope,
        beginOperation,
        isOperationOwner,
        markWriteStarted,
        finishOperation,
        isOperationBlocked,
        canInspectRecovery,
        isRecoveryRunning,
        inspectRecovery,
      }}>
        {children}
      </BackendOperationContext.Provider>
    </BackendLiveContext.Provider>
  );
}

/** Safe outside the provider for isolated component tests. */
export function useBackendLiveContent(): LiveContext {
  return useContext(BackendLiveContext);
}
