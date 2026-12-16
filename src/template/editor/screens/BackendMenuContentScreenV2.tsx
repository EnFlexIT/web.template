import { Infobox } from "@/template/components/design-system/ui-elements/Infobox";
import { useUnistyles } from "react-native-unistyles";
import { BaseModal } from "@/template/components/design-system/ui-elements/BaseModal";
import { BackendPropertiesDraftV2 } from "../components/BackendPropertiesDraftV2";
import { buildPropertiesDraftV2, readPropertiesDraftV2, type PropertiesDraft } from "../adapters/buildPropertiesDraftV2";
import { BackendTableDraftV2 } from "../components/BackendTableDraftV2";
import { buildTableDraftV2, readTableDraftV2, type TableDraft } from "../adapters/buildTableDraftV2";
import { BackendImageDraftV2 } from "../components/BackendImageDraftV2";
import { buildImageDraftV2, type ImageDraft } from "../adapters/buildImageDraftV2";
import { BackendContentTransferV2 } from "../components/BackendContentTransferV2";
import { useTranslation } from "react-i18next";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useStore } from "react-redux";

import {
  ActionButton,
} from "@/template/components/design-system/ui-elements/ActionButton";

import {
  selectBackendContentWriteContext,
} from "../adapters/updateBackendContentElementFromStore";

import {
  executeBackendContentOrderSaveV2,
  BackendOrderSaveError,
} from "../adapters/executeBackendContentOrderSaveV2";

import {
  sortBackendContentV2,
  planBackendContentReorderV2,
  type ReorderDirection,
} from "../adapters/planBackendContentReorderV2";

import {
  moveBackendContentElementFromStoreV2,
} from "../adapters/moveBackendContentElementV2";

import {
  removeBackendContentAssignmentFromStoreV2,
} from "../adapters/removeBackendContentAssignmentV2";

import {
  executeBackendContentRemovalV2,
  canRemoveBackendContentV2,
  BackendContentRemovalError,
} from "../adapters/executeBackendContentRemovalV2";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  useAppSelector,
} from "@/template/state/store/useAppSelector";

import {
  loadBackendMenuContentFromStore,
} from "../adapters/loadBackendMenuContentFromStore";

import type {
  BackendEditorBlockV2,
} from "../adapters/mapBackendContentToEditorV2";

import {
  BackendTextBlockEditorV2,
} from "../components/BackendTextBlockEditorV2";

import {
  ContentTextBlockViewer,
} from "../components/ContentTextBlockViewer";
import { BackendDisplayContentV2 } from "../components/BackendDisplayContentV2";
import { BackendChartDraftV2 } from "../components/BackendChartDraftV2";
import { readChartDraftV2 } from "../adapters/readChartDraftV2";

import {
  buildBackendStructuredUpdateRequestV2,
  readBackendImageDraftV2,
} from "../adapters/buildBackendChartUpdateRequestV2";

import {
  saveBackendChartWithConflictCheckV2,
  ChartUpdateErrorV2,
  canUpdateStructuredChartLocallyV2,
  canUpdateStructuredTargetLocallyV2,
} from "../adapters/saveBackendChartWithConflictCheckV2";

import {
  useCoordinatedTextOperationV2,
} from "../context/useCoordinatedTextOperationV2";
import {
  buildChartDraftV2,
  type ChartDraft,
} from "../adapters/buildChartDraftV2";

import {
  ThemedText,
} from "@/template/components/design-system/themed/ThemedText";


import { BackendNewTextDraftV2 } from "../components/BackendNewTextDraftV2";
import { getNextAccordionSelection } from "../layout/backendAccordionSelection";

import {
  useBackendLiveContent,
  useBackendContentOperationV2,
} from "../context/BackendContentLivePreviewContext";

import type {
  BackendContentOperationOutcome,
} from "../adapters/backendContentOperationCoordinatorV2";

import {
  selectCanEditInUiPreview,
} from "@/template/state/authorization/selectUiPreviewMode";

import {
  useOptionalLocalContentEditorPanel,
} from "../context/LocalContentEditorPanelContext";

export interface BackendMenuContentScreenV2Props {
  menuId: number;
  mode?: "viewer" | "editor";
}

/**
 * Isolated V2 backend content screen.
 *
 * Not registered in navigation.
 * Does not use or modify local editor drafts.
 */
export function BackendMenuContentScreenV2({
  menuId,
  mode = "viewer",
}: BackendMenuContentScreenV2Props) {
  const { theme: editorTheme } = useUnistyles();

  const { t } = useTranslation(["Editor"]);
  const editorMode = mode === "editor";
  const [textSectionExpanded, setTextSectionExpanded] =
    useState(true);
  const { width: windowWidth } = useWindowDimensions();
  const desktopSelectionEnabled = windowWidth >= 900;
  const panel = useOptionalLocalContentEditorPanel();

  const previewOnly =
    !editorMode &&
    panel?.backendWorkspaceActive === true &&
    panel?.backendEditorHidden === true;
  const store = useStore();
  const {
    getLiveBlockHtml,
    getLiveNewHtml,
    getLiveStructuredDraft,
    setLiveStructuredDraft,
    getLiveOrder,
    getOriginalOrder,
    setLiveOrder,
    setLiveBlockHtml,
    refreshVersion,
    requestRefresh,
    getSelectedBlockId,
    setSelectedBlockId,
    requestDesktopSelection,
    setDesktopEditorStatus,
  } = useBackendLiveContent();

  const {
    phase: operationPhase,
    available: operationAvailable,
    beginOperation,
    isOperationOwner,
    markWriteStarted,
    finishOperation,
    isOperationBlocked,
  } = useBackendContentOperationV2();

  const operationBlocked =
    !operationAvailable || operationPhase !== "idle";

  const selectedBlockId = getSelectedBlockId(menuId);
  const desktopEditorMode = editorMode && desktopSelectionEnabled;
  const liveNewHtml = getLiveNewHtml(menuId);
  const liveStructuredDraft =
    getLiveStructuredDraft?.(menuId) ?? null;
  const requestVersion = useRef(0);

  const sessionKey = useAppSelector(state => {
    const api = state.api;

    return [
      api.ip,
      api.authGeneration,
      api.isLoggedIn,
      api.isLoggingOut,
      api.isSwitchingServer,
    ].join("|");
  });

  const scopeKey = `${menuId}|${sessionKey}`;

  // Updated during render, so a late async response sees the current scope.
  const currentMoveScopeRef = useRef(scopeKey);
  currentMoveScopeRef.current = scopeKey;

  const screenMountedRef = useRef(false);

  useLayoutEffect(() => {
    screenMountedRef.current = true;

    return () => {
      screenMountedRef.current = false;
    };
  }, []);

  const [blocks, setBlocks] = useState<BackendEditorBlockV2[]>([]);
  const [expandedBlockId, setExpandedBlockId] = useState<number | null>(null);
  const [desktopEditRequest, setDesktopEditRequest] = useState<{
    elementId: number;
    version: number;
  } | null>(null);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [pendingMove, setPendingMove] = useState<{
    elementId: number;
    direction: ReorderDirection;
    scopeKey: string;
  } | null>(null);

  const [moving, setMoving] = useState(false);
  const [moveMessage, setMoveMessage] = useState("");
  const moveBusyRef = useRef(false);

  const moveMessageSuccess = [
    "backendContent.orderSaved",
    "backendContent.orderReloaded",
  ].includes(moveMessage);

  const moveMessageWarning = [
    "backendContent.orderPartial",
    "backendContent.orderUncertain",
    "backendContent.orderReloadFailed",
  ].includes(moveMessage);

  useEffect(() => {
    if (!moveMessageSuccess) {
      return;
    }

    const timeout = setTimeout(() => {
      setMoveMessage("");
    }, 5000);

    return () => clearTimeout(timeout);
  }, [moveMessage, moveMessageSuccess]);

  const [pendingRemoval, setPendingRemoval] = useState<{
    elementId: number;
    scopeKey: string;
  } | null>(null);

  const [removing, setRemoving] = useState(false);
  const [removeMessage, setRemoveMessage] = useState("");
  const removeBusyRef = useRef(false);

  const canMove = useAppSelector(state => {
    const context = selectBackendContentWriteContext(state);

    return (
      state.backendRoles.status === "ready" &&
      selectCanEditInUiPreview(state) &&
      context.isLoggedIn &&
      context.canEdit &&
      !context.isSwitchingServer &&
      !context.isLoggingOut &&
      context.server.trim().length > 0
    );
  });

  useEffect(() => {
    setPendingMove(null);
    setMoveMessage("");
    setPendingRemoval(null);
    setRemoveMessage("");
    setExpandedBlockId(null);
  }, [scopeKey]);

  const getState = useCallback(
    () => store.getState() as TemplateRootState,
    [store],
  );

  const reload = useCallback(async () => {
    const version = ++requestVersion.current;

    setLoading(true);
    setError("");

    try {
      const result = await loadBackendMenuContentFromStore({
        menuId,
        getState,
      });

      if (version !== requestVersion.current) {
        return;
      }

      setBlocks(sortBackendContentV2(result));
      setLoadedScope(scopeKey);
    } catch {
      if (version !== requestVersion.current) {
        return;
      }

      setBlocks([]);
      setLoadedScope(null);
      setError(
        "backendContent.loadFailed",
      );

      throw new Error("Backend content reload failed");
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
      }
    }
  }, [menuId, getState, scopeKey]);

  useEffect(() => {
    void reload().catch(() => {
      // The error is already displayed by reload().
    });

    return () => {
      requestVersion.current += 1;
    };
  }, [reload, refreshVersion]);

  const ready = loadedScope === scopeKey;

  const [existingChartEdit, setExistingChartEdit] = useState<{
    scopeKey: string;
    elementId: number;
    draft: ChartDraft | ImageDraft | TableDraft | PropertiesDraft;
    original: unknown;
  } | null>(null);

  const existingChartEditRef = useRef(existingChartEdit);
  existingChartEditRef.current = existingChartEdit;

  const chartOperation =
    useCoordinatedTextOperationV2(menuId, getState);

  const [chartSaving, setChartSaving] = useState(false);

  const chartSaveBusyRef = useRef(false);

  const [chartSaveMessage, setChartSaveMessage] =
    useState("");

  const [chartSaveLocked, setChartSaveLocked] =
    useState(false);

  const [existingSaveDraft, setExistingSaveDraft] =
    useState<ChartDraft | ImageDraft | TableDraft | PropertiesDraft | null>(null);

  useLayoutEffect(() => {
    setChartSaveMessage("");
    setChartSaveLocked(false);
    setExistingSaveDraft(null);
  }, [scopeKey]);

  const activeExistingChart =
    editorMode &&
    desktopEditorMode &&
    canMove &&
    ready &&
    !loading &&
    (
      !operationBlocked ||
      chartSaving ||
      chartSaveBusyRef.current
    ) &&
    existingChartEdit?.scopeKey === scopeKey &&
    existingChartEdit.elementId === selectedBlockId &&
    blocks.some(block =>
      block.backendContentId === existingChartEdit.elementId &&
      block.kind !== "text" &&
      block.original.editable === true &&
      ("chartType" in existingChartEdit.draft
        ? readChartDraftV2(block.original) !== null
        : "columns" in existingChartEdit.draft
          ? readTableDraftV2(block.original) !== null
          : "entries" in existingChartEdit.draft
            ? readPropertiesDraftV2(block.original) !== null
            : readBackendImageDraftV2(block.original) !== null)
    )
      ? existingChartEdit
      : null;

  const cancelExistingChart = useCallback(() => {
    existingChartEditRef.current = null;
    setLiveStructuredDraft?.(menuId, null);
    setExistingSaveDraft(null);
    setExistingChartEdit(null);
  }, [menuId, setLiveStructuredDraft]);

  useLayoutEffect(() => {
    if (existingChartEdit && !activeExistingChart) {
      cancelExistingChart();
    }
  }, [
    existingChartEdit,
    activeExistingChart,
    cancelExistingChart,
  ]);

  useLayoutEffect(() => {
    if (!existingChartEdit) return;

    existingChartEditRef.current = existingChartEdit;

    return () => {
      existingChartEditRef.current = null;
      setLiveStructuredDraft?.(menuId, null);
    };
  }, [
    existingChartEdit,
    menuId,
    setLiveStructuredDraft,
  ]);

  const publishExistingChart = useCallback(
    (content: ReturnType<typeof buildChartDraftV2>) => {
      const session = existingChartEdit;

      if (
        !session ||
        existingChartEditRef.current !== session ||
        currentMoveScopeRef.current !== session.scopeKey ||
        !screenMountedRef.current
      ) {
        return;
      }

      setLiveStructuredDraft?.(menuId, {
        kind: "chart",
        elementId: session.elementId,
        content,
      });
    },
    [
      existingChartEdit,
      menuId,
      setLiveStructuredDraft,
    ],
  );

  const receiveExistingSaveDraft = useCallback(
    (draft: ChartDraft | ImageDraft | TableDraft | PropertiesDraft | null) => {
      const session = existingChartEdit;

      if (
        !session ||
        existingChartEditRef.current !== session ||
        currentMoveScopeRef.current !== session.scopeKey ||
        !screenMountedRef.current ||
        chartSaveBusyRef.current
      ) {
        return;
      }

      setExistingSaveDraft(draft);
    },
    [existingChartEdit],
  );

  const publishExistingImage = useCallback(
    (content: ReturnType<typeof buildImageDraftV2>) => {
      const session = existingChartEdit;

      if (
        !session ||
        "chartType" in session.draft ||
        existingChartEditRef.current !== session ||
        currentMoveScopeRef.current !== session.scopeKey ||
        !screenMountedRef.current
      ) {
        return;
      }

      setLiveStructuredDraft?.(menuId, {
        kind: "image",
        elementId: session.elementId,
        content,
      });
    },
    [existingChartEdit, menuId, setLiveStructuredDraft],
  );

  const publishExistingTable = useCallback(
    (content: ReturnType<typeof buildTableDraftV2>) => {
      const session = existingChartEdit;

      if (
        !session ||
        !("columns" in session.draft) ||
        existingChartEditRef.current !== session ||
        currentMoveScopeRef.current !== session.scopeKey ||
        !screenMountedRef.current
      ) {
        return;
      }

      setLiveStructuredDraft?.(menuId, {
        kind: "table",
        elementId: session.elementId,
        content,
      });
    },
    [existingChartEdit, menuId, setLiveStructuredDraft],
  );

  const publishExistingProperties = useCallback(
    (content: ReturnType<typeof buildPropertiesDraftV2>) => {
      const session = existingChartEdit;

      if (
        !session ||
        !("entries" in session.draft) ||
        existingChartEditRef.current !== session ||
        currentMoveScopeRef.current !== session.scopeKey ||
        !screenMountedRef.current
      ) {
        return;
      }

      setLiveStructuredDraft?.(menuId, {
        kind: "properties",
        elementId: session.elementId,
        content,
      });
    },
    [existingChartEdit, menuId, setLiveStructuredDraft],
  );

  const existingUpdateAvailable =
    activeExistingChart !== null &&
    ("chartType" in activeExistingChart.draft
      ? canUpdateStructuredChartLocallyV2(
          menuId, getState().api?.ip,
          activeExistingChart.draft.chartType,
        )
      : canUpdateStructuredTargetLocallyV2(
          menuId, getState().api?.ip,
        ));

  const existingUpdateValid =
    activeExistingChart !== null &&
    existingSaveDraft !== null &&
    buildBackendStructuredUpdateRequestV2({
      elementId: activeExistingChart.elementId,
      original: activeExistingChart.original,
      draft: existingSaveDraft,
    }).ok;

  const saveExistingChart = async () => {
    const session = activeExistingChart;
    const draft = existingSaveDraft;

    if (
      !existingUpdateAvailable ||
      !session ||
      !draft ||
      !existingUpdateValid ||
      chartSaving ||
      chartSaveBusyRef.current ||
      chartSaveLocked ||
      chartOperation.blocked
    ) {
      return;
    }

    const active = chartOperation.start("update");

    if (!active) return;

    chartSaveBusyRef.current = true;
    setChartSaving(true);
    setChartSaveMessage("");

    let verified = false;

    const isCurrent = () =>
      active.isCurrent() &&
      screenMountedRef.current &&
      currentMoveScopeRef.current === session.scopeKey &&
      existingChartEditRef.current === session;

    try {
      await saveBackendChartWithConflictCheckV2({
        menuId,
        elementId: session.elementId,
        original: session.original,
        draft,
        getState,
        isCurrent,
        onWriteStarted: active.onWriteStarted,
      });

      verified = true;

      if (!isCurrent()) return;

      cancelExistingChart();

      setChartSaveMessage(
        "backendContent.chartUpdate.saved",
      );

      try {
        await reload();
      } catch {
        if (
          active.isCurrent() &&
          currentMoveScopeRef.current === session.scopeKey
        ) {
          setChartSaveMessage(
            "backendContent.chartUpdate.reloadFailed",
          );
        }
      } finally {
        if (
          active.isCurrent() &&
          screenMountedRef.current &&
          currentMoveScopeRef.current === session.scopeKey
        ) {
          requestRefresh(menuId);
        }
      }
    } catch (error) {
      if (!isCurrent()) return;

      const attempted =
        active.hasStartedWriting() ||
        (
          error instanceof ChartUpdateErrorV2 &&
          error.writeAttempted
        );

      setChartSaveLocked(attempted);

      if (attempted) {
        setChartSaveMessage(
          "backendContent.chartUpdate.uncertain",
        );
      } else if (error instanceof ChartUpdateErrorV2) {
        setChartSaveMessage(
          `backendContent.chartUpdate.errors.${error.code}`,
        );
      } else {
        setChartSaveMessage(
          "backendContent.chartUpdate.errors.requestFailed",
        );
      }
    } finally {
      active.finish(verified);
      chartSaveBusyRef.current = false;

      if (screenMountedRef.current) {
        setChartSaving(false);
      }
    }
  };

  const createOperationGuard = () => {
    const initial = {
      ...selectBackendContentWriteContext(getState()),
    };

    const initialScope = currentMoveScopeRef.current;

    return () => {
      const current =
        selectBackendContentWriteContext(getState());

      return (
        currentMoveScopeRef.current === initialScope &&
        current.client === initial.client &&
        current.server === initial.server &&
        current.authGeneration === initial.authGeneration &&
        current.isLoggedIn &&
        current.canEdit &&
        !current.isLoggingOut &&
        !current.isSwitchingServer
      );
    };
  };

  const liveOrder = desktopSelectionEnabled
    ? getLiveOrder(menuId)
    : null;

  const originalOrder = desktopSelectionEnabled
    ? getOriginalOrder(menuId)
    : null;

  const baselineIds = originalOrder
    ? [...originalOrder]
        .sort((a, b) => a.position - b.position)
        .map(entry => entry.backendContentId)
    : blocks.map(block => block.backendContentId);

  const validLiveOrder =
    liveOrder !== null &&
    liveOrder.length === blocks.length &&
    new Set(liveOrder).size === liveOrder.length &&
    liveOrder.every(id =>
      blocks.some(block => block.backendContentId === id),
    );

  const displayedBlocks = validLiveOrder
    ? [...blocks].sort(
        (a, b) =>
          liveOrder.indexOf(a.backendContentId) -
          liveOrder.indexOf(b.backendContentId),
      )
    : blocks;

  const hasLocalReorder =
    validLiveOrder &&
    displayedBlocks.some(
      (block, index) =>
        block.backendContentId !== baselineIds[index],
    );

  const requestMove = (
    elementId: number,
    direction: ReorderDirection,
  ) => {
    if (isOperationBlocked()) return;

    if (
      moveBusyRef.current ||
      removeBusyRef.current ||
      loading ||
      !ready ||
      !canMove
    ) {
      return;
    }

    if (desktopEditorMode) {
      const ids = displayedBlocks.map(block => block.backendContentId);
      const index = ids.indexOf(elementId);

      if (index < 0) {
        return;
      }

      const targetIndex =
        direction === "up" ? index - 1 : index + 1;

      if (targetIndex < 0 || targetIndex >= ids.length) {
        return;
      }

      const nextIds = [...ids];

      [nextIds[index], nextIds[targetIndex]] = [
        nextIds[targetIndex],
        nextIds[index],
      ];

      setLiveOrder(
        menuId,
        nextIds,
        blocks.map(block => ({
          backendContentId: block.backendContentId,
          position: block.position,
        })),
      );
      setMoveMessage("");
      return;
    }

    try {
      const planned = planBackendContentReorderV2(
        blocks,
        menuId,
        elementId,
        direction,
      );

      if (!planned) {
        return;
      }

      setPendingMove({ elementId, direction, scopeKey });
      setMoveMessage("");
    } catch {
      setPendingMove(null);
      setMoveMessage(
        "backendContent.orderAmbiguous",
      );
    }
  };

  const confirmMove = async () => {
    if (
      !screenMountedRef.current ||
      !editorMode ||
      currentMoveScopeRef.current !== scopeKey ||
      isOperationBlocked()
    ) {
      return;
    }
    const pending = pendingMove;

    if (
      !pending ||
      pending.scopeKey !== currentMoveScopeRef.current ||
      moveBusyRef.current ||
      removeBusyRef.current ||
      loading ||
      !ready ||
      !canMove
    ) {
      return;
    }


    const originalGuard = createOperationGuard();
    const isSessionCurrent = () => {
      const state = getState();

      return (
        screenMountedRef.current &&
        originalGuard() &&
        state.backendRoles.status === "ready" &&
        selectCanEditInUiPreview(state)
      );
    };

    if (!isSessionCurrent()) return;

    const token = beginOperation(
      "reorder",
      [menuId],
    );

    if (token === null) return;

    const isCurrent = () =>
      isSessionCurrent() &&
      isOperationOwner(token);

    let outcome: BackendContentOperationOutcome = "aborted";
    let writeStarted = false;

    moveBusyRef.current = true;
    setMoving(true);
    setPendingMove(null);
    setMoveMessage("");

    try {
      const request = planBackendContentReorderV2(
        blocks,
        menuId,
        pending.elementId,
        pending.direction,
      );

      if (!request) {
        return;
      }

      const ordered = sortBackendContentV2(blocks);
      const desiredIds = ordered.map(
        block => block.backendContentId,
      );

      const sourceIndex = desiredIds.indexOf(
        request.elementId,
      );

      desiredIds.splice(sourceIndex, 1);
      desiredIds.splice(
        request.position - 1,
        0,
        request.elementId,
      );

      await executeBackendContentOrderSaveV2({
        menuId,
        original: ordered,
        desiredIds,
        load: () =>
          loadBackendMenuContentFromStore({
            menuId,
            getState,
          }),
        move: request => {
          if (!isCurrent()) {
            throw new Error("Content operation is stale");
          }

          if (!isCurrent() || !markWriteStarted(token)) {
            throw new Error("Content operation is stale");
          }

          writeStarted = true;

          return moveBackendContentElementFromStoreV2({
            request,
            getState,
          });
        },
        isCurrent,
      });

      outcome = "verified";

      if (!isCurrent()) {
        return;
      }

      // A response from an old menu/session must not update this view.
      if (!isCurrent()) {
        return;
      }

      try {
        await reload();

        if (!isCurrent()) {
          return;
        }

        setMoveMessage(
          "backendContent.orderReloaded",
        );
      } catch {
        if (!isCurrent()) {
          return;
        }

        setMoveMessage(
          "backendContent.orderReloadFailed",
        );
      }
    } catch {
      if (!isCurrent()) {
        return;
      }

      setMoveMessage(
        "backendContent.orderUncertain",
      );

      try {
        await reload();
      } catch {
        // reload() already displays its own loading error.
      }
    } finally {
      if (writeStarted && outcome !== "verified") {
        outcome = "uncertain";
      }

      // The write result remains session-scoped.
      // Local busy state belongs to this mounted screen.
      const canUpdateUi = screenMountedRef.current;

      finishOperation(token, outcome);

      moveBusyRef.current = false;

      if (canUpdateUi) {
        setMoving(false);
      }
    }
  };

  const hasUnsavedPreview = () =>
    liveStructuredDraft !== null ||
    liveNewHtml !== null ||
    blocks.some(block => {
      if (block.kind !== "text") {
        return false;
      }

      const draft = getLiveBlockHtml(menuId, block.backendContentId);

      return draft !== undefined && draft !== block.html;
    });

  const saveLiveOrder = async () => {
    if (
      !screenMountedRef.current ||
      !editorMode ||
      currentMoveScopeRef.current !== scopeKey ||
      isOperationBlocked()
    ) {
      return;
    }
    if (
      !desktopEditorMode ||
      !hasLocalReorder ||
      !liveOrder ||
      !ready ||
      loading ||
      moving ||
      removing ||
      !canMove ||
      moveBusyRef.current ||
      removeBusyRef.current
    ) {
      return;
    }

    if (hasUnsavedPreview()) {
      setMoveMessage(
        "backendContent.unsavedText",
      );
      return;
    }

    const desiredIds = [...liveOrder];
    const originalGuard = createOperationGuard();
    let backendVerified = false;

    const isSessionCurrent = () => {
      const state = getState();

      return (
        screenMountedRef.current &&
        originalGuard() &&
        state.backendRoles.status === "ready" &&
        selectCanEditInUiPreview(state)
      );
    };

    if (!isSessionCurrent()) return;

    const token = beginOperation(
      "reorder",
      [menuId],
    );

    if (token === null) return;

    const isCurrent = () =>
      isSessionCurrent() &&
      isOperationOwner(token);

    let outcome: BackendContentOperationOutcome = "aborted";
    let writeStarted = false;

    moveBusyRef.current = true;
    setMoving(true);
    setMoveMessage("");
    setPendingMove(null);

    try {
      await executeBackendContentOrderSaveV2({
        menuId,
        original: originalOrder ?? blocks,
        desiredIds,
        load: () =>
          loadBackendMenuContentFromStore({
            menuId,
            getState,
          }),
        move: request => {
          if (!isCurrent()) {
            throw new Error("Content operation is stale");
          }

          if (!isCurrent() || !markWriteStarted(token)) {
            throw new Error("Content operation is stale");
          }

          writeStarted = true;

          return moveBackendContentElementFromStoreV2({
            request,
            getState,
          });
        },
        isCurrent,
      });

      outcome = "verified";

      if (!isCurrent()) {
        return;
      }

      backendVerified = true;

      if (!isCurrent()) {
        return;
      }

      // Backend wurde bestätigt. Jetzt die Anzeige aktualisieren.
      await reload();

      if (!isCurrent()) {
        return;
      }

      setLiveOrder(menuId, null);
      requestRefresh(menuId);

      setMoveMessage(
        "backendContent.orderSaved",
      );
    } catch (error) {
      if (!isCurrent()) {
        return;
      }

      const attemptedWrites =
        error instanceof BackendOrderSaveError
          ? error.attemptedWrites
          : 0;

      if (backendVerified) {
        setLiveOrder(menuId, null);

        setMoveMessage(
          "backendContent.orderReloadFailed",
        );

        requestRefresh(menuId);
      } else if (attemptedWrites > 0) {
        setMoveMessage(
          "backendContent.orderPartial",
        );

        // Nach einem möglichen Schreibzugriff den tatsächlichen
        // Backend-Zustand laden. Lokalen Entwurf behalten.
        try {
          await reload();
        } catch {
          // reload() zeigt den Ladefehler bereits an.
        }
      } else {
        setMoveMessage(
          "backendContent.orderAborted",
        );
      }
    } finally {
      if (writeStarted && outcome !== "verified") {
        outcome = "uncertain";
      }

      // The write result remains session-scoped.
      // Local busy state belongs to this mounted screen.
      const canUpdateUi = screenMountedRef.current;

      finishOperation(token, outcome);

      moveBusyRef.current = false;

      if (canUpdateUi) {
        setMoving(false);
      }
    }
  };
  const requestRemoval = (elementId: number) => {
    if (isOperationBlocked()) return;

    if (desktopEditorMode && hasLocalReorder) {
      setRemoveMessage(
        "backendContent.unsavedOrder",
      );
      return;
    }

    if (
      !editorMode ||
      !canMove ||
      !ready ||
      loading ||
      moving ||
      moveBusyRef.current ||
      removeBusyRef.current
    ) {
      return;
    }

    const block = blocks.find(
      item => item.backendContentId === elementId,
    );

    if (
      !canRemoveBackendContentV2(block)
    ) {
      return;
    }

    if (hasUnsavedPreview()) {
      setRemoveMessage(
        "backendContent.removeUnsaved",
      );

      return;
    }

    setPendingMove(null);
    setPendingRemoval({ elementId, scopeKey });
    setRemoveMessage("");
  };

  const confirmRemoval = async () => {
    if (__DEV__) console.info("[Removal] Confirmation received");

    const reportAbort = (reason: string) => {
      if (__DEV__) console.warn("[Removal]", reason);

      if (
        screenMountedRef.current &&
        currentMoveScopeRef.current === scopeKey &&
        !removeBusyRef.current
      ) {
        setPendingRemoval(null);
        setRemoveMessage("backendContent.removeAborted");
      }
    };

    if (
      !screenMountedRef.current ||
      !editorMode ||
      currentMoveScopeRef.current !== scopeKey ||
      isOperationBlocked()
    ) {
      return;
    }
    if (hasLocalReorder) {
      setPendingRemoval(null);

      setRemoveMessage(
        "backendContent.unsavedOrder",
      );

      return;
    }

    const pending = pendingRemoval;

    if (
      !pending ||
      pending.scopeKey !== currentMoveScopeRef.current ||
      !editorMode ||
      !canMove ||
      !ready ||
      loading ||
      moving ||
      moveBusyRef.current ||
      removeBusyRef.current
    ) {
      return;
    }

    const block = blocks.find(
      item => item.backendContentId === pending.elementId,
    );

    if (
      !canRemoveBackendContentV2(block)
    ) {
      setPendingRemoval(null);
      return;
    }

    if (hasUnsavedPreview()) {
      setPendingRemoval(null);

      setRemoveMessage(
        "backendContent.removeAbortedDraft",
      );

      return;
    }


    const originalGuard = createOperationGuard();
    const isSessionCurrent = () => {
      const state = getState();

      return (
        screenMountedRef.current &&
        originalGuard() &&
        state.backendRoles.status === "ready" &&
        selectCanEditInUiPreview(state)
      );
    };

    if (!isSessionCurrent()) {
      reportAbort("Session or permission check failed");
      return;
    }

    const token = beginOperation(
      "remove",
      [menuId],
    );

    if (token === null) {
      reportAbort("Operation could not be started");
      return;
    }

    const isCurrent = () =>
      isSessionCurrent() &&
      isOperationOwner(token);

    let outcome: BackendContentOperationOutcome = "aborted";
    let writeStarted = false;

    removeBusyRef.current = true;
    setRemoving(true);
    setPendingRemoval(null);
    setRemoveMessage("");

    try {
      if (__DEV__) console.info("[Removal] Starting preflight");

      await executeBackendContentRemovalV2({
        elementId: pending.elementId,
        original: blocks,
        load: () =>
          loadBackendMenuContentFromStore({
            menuId,
            getState,
          }),
        remove: () => {
          if (!isCurrent()) {
            throw new Error("Content operation is stale");
          }

          if (!isCurrent() || !markWriteStarted(token)) {
            throw new Error("Content operation is stale");
          }

          writeStarted = true;
          if (__DEV__) console.info("[Removal] Sending API request");

          return removeBackendContentAssignmentFromStoreV2({
            menuId,
            elementId: pending.elementId,
            getState,
          });
        },
        isCurrent,
      });

      outcome = "verified";
      if (__DEV__) console.info("[Removal] Backend removal verified");

      if (!isCurrent()) {
        return;
      }

      if (!isCurrent()) {
        return;
      }

      setExpandedBlockId(current =>
        current === pending.elementId ? null : current,
      );

      requestRefresh(menuId);

      setRemoveMessage(
        "backendContent.removeSuccess",
      );
    } catch (error: unknown) {
      if (__DEV__) {
        console.warn(
          "[Removal] Failed:",
          error instanceof Error ? error.message : "Unknown error"
        );
      }
      if (!isCurrent()) {
        return;
      }

      if (
        error instanceof BackendContentRemovalError &&
        !error.attemptedWrite
      ) {
        setRemoveMessage(
          "backendContent.removeAborted",
        );

        requestRefresh(menuId);
        return;
      }

      requestRefresh(menuId);
      setRemoveMessage("backendContent.removeUncertain");

    } finally {
      if (writeStarted && outcome !== "verified") {
        outcome = "uncertain";
      }

      // The write result remains session-scoped.
      // Local busy state belongs to this mounted screen.
      const canUpdateUi = screenMountedRef.current;

      finishOperation(token, outcome);

      removeBusyRef.current = false;

      if (canUpdateUi) {
        setRemoving(false);
      }
    }
  };
  const renderStatusMessage = (
    message: string,
    tone: "success" | "warning" | "error",
    testID: string,
    title?: string,
  ) => {
    return (
      <View
        testID={testID}
        accessibilityRole="alert"
        style={{ width: "100%" }}
      >
        <Infobox
          title={title ?? t(message)}
          subtitle={title ? t(message) : undefined}
          tone={tone === "error" ? "danger" : tone}
        />
      </View>
    );
  };

  const renderMoveActions = (
    elementId: number,
    index: number,
    compact = false,
  ) => {
    if (
      operationBlocked ||
      !canMove ||
      moving ||
      removing ||
      !ready ||
      loading
    ) {
      return null;
    }

    return (
      <View style={{ flexDirection: "row", gap: compact ? 6 : 8, flexWrap: "wrap", minWidth: 0, maxWidth: "100%" }}>
        {(desktopEditorMode || index > 0) && (
          <ActionButton
            label={compact ? undefined : t("backendContent.moveUp")}
            icon={compact ? "arrow-up" : undefined}
            iconSize={18}
            tooltip={compact ? t("backendContent.moveUpHint") : undefined}
            variant="secondary"
            disabled={desktopEditorMode && index === 0}
            onPress={() => requestMove(elementId, "up")}
          />
        )}
        {(desktopEditorMode || index < blocks.length - 1) && (
          <ActionButton
            label={compact ? undefined : t("backendContent.moveDown")}
            icon={compact ? "arrow-down" : undefined}
            iconSize={18}
            tooltip={compact ? t("backendContent.moveDownHint") : undefined}
            variant="secondary"
            disabled={desktopEditorMode && index === blocks.length - 1}
            onPress={() => requestMove(elementId, "down")}
          />
        )}
      </View>
    );
  };

  return (
    <ScrollView style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ padding: 16 }}>
      <View style={{ gap: 16 }}>
        {editorMode && (
          <ThemedText style={{ fontSize: 22, fontWeight: "600" }}>
            {t("backendContent.editTitle")}
          </ThemedText>
        )}

        {editorMode &&
          !existingChartEdit &&
          canMove &&
          ready &&
          !loading &&
          !moving &&
          !removing &&
          !hasLocalReorder && (
          <View style={{
            gap: 12,
            padding: 14,
            minWidth: 0,
            borderWidth: 1,
            borderRadius: 8,
            borderColor: editorTheme.colors.border,
            backgroundColor: editorTheme.colors.card,
          }}>

          <BackendNewTextDraftV2
            enableContentSelection
            key={scopeKey}
            menuId={menuId}
            position={blocks.length + 1}
            getState={getState}
            onSaved={async () => {
                        await reload();
                        requestRefresh(menuId);
                      }}
          />
          </View>
        )}

        <View
          style={editorMode ? {
            padding: 14,
            gap: 12,
            borderWidth: 1,
            borderRadius: 8,
            borderColor: editorTheme.colors.border,
            backgroundColor: editorTheme.colors.card,
            minWidth: 0,
          } : {
            gap: 16,
          }}
        >
          {editorMode && (
            <Pressable
              testID="backend-text-section-toggle"
              accessibilityRole="button"
              accessibilityLabel={t("backendContent.contentEditing")}
              accessibilityState={{
                expanded: textSectionExpanded,
              }}
              onPress={() => setTextSectionExpanded(value => !value)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                minHeight: 36,
                gap: 8,
              }}
            >
              <ThemedText style={{
                fontSize: 16,
                fontWeight: "600",
              }}>
                {t("backendContent.contentEditing")}
              </ThemedText>

              <ThemedText>
                {textSectionExpanded ? "\u25B2" : "\u25BC"}
              </ThemedText>
            </Pressable>
          )}

          <View style={{
            gap: editorMode ? 10 : 16,
            display: editorMode && !textSectionExpanded
              ? "none"
              : "flex",
          }}>


        {editorMode && !!chartSaveMessage && renderStatusMessage(
          chartSaveMessage,
          chartSaveMessage === "backendContent.chartUpdate.saved"
            ? "success"
            : [
                "backendContent.chartUpdate.reloadFailed",
                "backendContent.chartUpdate.uncertain",
                "backendContent.chartUpdate.errors.contentConflict",
              ].includes(chartSaveMessage)
              ? "warning"
              : "error",
          "backend-save-notification"
        )}

        {editorMode &&
          activeExistingChart && (
          <View style={{ gap: 12 }}>
            {"chartType" in activeExistingChart.draft ? (
            <BackendChartDraftV2
              key={`${scopeKey}|existing-chart|${activeExistingChart.elementId}`}
              chartType={activeExistingChart.draft.chartType}
              initialDraft={activeExistingChart.draft}
              menuId={menuId}
              disabled={operationBlocked || chartSaving}
              onExistingPreviewChange={publishExistingChart}
              saving={chartSaving}
              saveAvailable={existingUpdateAvailable}
              onSaveDraftChange={receiveExistingSaveDraft}
            />
            ) : "entries" in activeExistingChart.draft ? (
              <BackendPropertiesDraftV2
                key={activeExistingChart.elementId}
                menuId={menuId}
                initialDraft={activeExistingChart.draft}
                disabled={operationBlocked || chartSaving}
                saveAvailable={existingUpdateAvailable}
                onExistingPreviewChange={publishExistingProperties}
                onSaveDraftChange={receiveExistingSaveDraft}
              />
            ) : "columns" in activeExistingChart.draft ? (
              <BackendTableDraftV2
                key={activeExistingChart.elementId}
                menuId={menuId}
                initialDraft={activeExistingChart.draft}
                disabled={operationBlocked || chartSaving}
                saveAvailable={existingUpdateAvailable}
                onExistingPreviewChange={publishExistingTable}
                onSaveDraftChange={receiveExistingSaveDraft}
              />
            ) : (
              <BackendImageDraftV2
                key={activeExistingChart.elementId}
                menuId={menuId}
                initialDraft={activeExistingChart.draft}
                disabled={operationBlocked || chartSaving}
                saveAvailable={existingUpdateAvailable}
                onExistingPreviewChange={publishExistingImage}
                onSaveDraftChange={receiveExistingSaveDraft}
              />
            )}

            <ActionButton
              label={
                chartSaving
                  ? t("backendContent.savingOnline")
                  : t("backendContent.saveOnline")
              }
              disabled={
                !existingUpdateAvailable ||
                !existingUpdateValid ||
                chartOperation.blocked ||
                chartSaving ||
                chartSaveLocked
              }
              onPress={() => void saveExistingChart()}
            />

            {!existingUpdateAvailable && (
              <ThemedText>
                {t("backendContent.structuredSave.disabled")}
              </ThemedText>
            )}

            {existingUpdateAvailable &&
              !existingUpdateValid &&
              !chartSaving && (
                <ThemedText>
                  {t("backendContent.chartUpdate.invalid")}
                </ThemedText>
              )}

            <ActionButton
              label={t("backendContent.cancel")}
              variant="secondary"
              disabled={chartSaving}
              onPress={() => {
                if (!chartSaveBusyRef.current) {
                  cancelExistingChart();
                }
              }}
            />
          </View>
        )}



        {loading && (
          <ThemedText>{t("backendContent.loading")}</ThemedText>
        )}

        {!!error && (
          <ThemedText>{t(error)}</ThemedText>
        )}

        {!!moveMessage && renderStatusMessage(
          moveMessage,
          moveMessageSuccess
            ? "success"
            : moveMessageWarning
              ? "warning"
              : "error",
          "backend-order-save-notification",
          moveMessageSuccess
            ? t("backendContent.orderSuccessTitle")
            : moveMessageWarning
              ? t("backendContent.orderWarningTitle")
              : t("backendContent.orderErrorTitle")
        )}

        {!!removeMessage && renderStatusMessage(
          removeMessage,
          removeMessage === "backendContent.removeSuccess"
            ? "success"
            : [
                "backendContent.removeUncertain",
                "backendContent.removeUnsaved",
                "backendContent.removeAbortedDraft",
                "backendContent.unsavedOrder",
              ].includes(removeMessage)
              ? "warning"
              : "error",
          "backend-remove-notification"
        )}

        {removing && (
          <ThemedText>{t("backendContent.removing")}</ThemedText>
        )}

        {editorMode &&
         pendingRemoval &&
         !removing &&
         pendingRemoval.scopeKey === scopeKey &&
         ready && (
          <BaseModal
            visible={true}
            onClose={() => setPendingRemoval(null)}
            width={520}
          >
          <View style={{ gap: 16 }}>
            <ThemedText style={{ fontSize: 19, fontWeight: "600" }}>
              {t("backendContent.confirmRemoval")}
            </ThemedText>

            <ThemedText>{t("backendContent.removeWarning")}</ThemedText>

            <View
              style={{
                flexDirection: "row",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <ActionButton
                label={t("backendContent.confirmRemove")}
                disabled={operationBlocked}
                onPress={() => void confirmRemoval()}
              />

              <ActionButton
                label={t("backendContent.cancel")}
                variant="secondary"
                onPress={() => setPendingRemoval(null)}
              />
            </View>
          </View>
          </BaseModal>
        )}

        {desktopEditorMode && hasLocalReorder && !moving && !removing && (
          <View style={{ gap: 8 }}>
            <ThemedText>{t("backendContent.orderPreview")}</ThemedText>
            <ActionButton
              label={t("backendContent.saveOrder")}
              disabled={operationBlocked}
                onPress={() => void saveLiveOrder()}
            />
            <ActionButton
              label={t("backendContent.discardOrder")}
              variant="secondary"
              onPress={() => {
                setLiveOrder(menuId, null);
                setPendingMove(null);
                setMoveMessage("");
              }}
            />
          </View>
        )}

        {moving && (
          <ThemedText>{t("backendContent.orderSaving")}</ThemedText>
        )}

        {editorMode && pendingMove && !moving && ready && (
          <View style={{ gap: 8 }}>
            <ThemedText>
              {t(
                pendingMove.direction === "up"
                  ? "backendContent.confirmMoveUp"
                  : "backendContent.confirmMoveDown",
                { id: pendingMove.elementId },
              )}
            </ThemedText>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <ActionButton
                label={t("backendContent.confirmMove")}
                disabled={operationBlocked}
                onPress={() => void confirmMove()}
              />
              <ActionButton
                label={t("backendContent.cancel")}
                variant="secondary"
                onPress={() => setPendingMove(null)}
              />
            </View>
          </View>
        )}

        {!loading && ready && blocks.length === 0 && (
          <ThemedText>{t("backendContent.empty")}</ThemedText>
        )}

        {desktopEditorMode &&
         !loading &&
         ready &&
         blocks.length > 0 &&
         (selectedBlockId === null ||
           !blocks.some(item => item.backendContentId === selectedBlockId)) && (
          <View
            testID="backend-desktop-no-selection"
            style={{
              gap: 8,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <ThemedText style={{ fontWeight: "600" }}>{t("backendContent.selectedText")}</ThemedText>

              <View style={{ flexDirection: "row", gap: 4 }}>
                <ActionButton
                  icon="edit"
                  iconSize={18}
                  tooltip={t("backendContent.selectTextFirst")}
                  variant="secondary"
                  disabled
                  onPress={() => {}}
                />
                <ActionButton
                  icon="arrow-up"
                  iconSize={18}
                  tooltip={t("backendContent.selectTextFirst")}
                  variant="secondary"
                  disabled
                  onPress={() => {}}
                />
                <ActionButton
                  icon="arrow-down"
                  iconSize={18}
                  tooltip={t("backendContent.selectTextFirst")}
                  variant="secondary"
                  disabled
                  onPress={() => {}}
                />
                <ActionButton
                  icon="delete"
                  iconSize={18}
                  tooltip={t("backendContent.selectTextFirst")}
                  variant="secondary"
                  disabled
                  onPress={() => {}}
                />
              </View>
            </View>

            <ThemedText>{t("backendContent.selectTextHint")}</ThemedText>
          </View>
        )}

        {!loading &&
          ready &&
          !(editorMode && existingChartEdit) &&
          displayedBlocks.map((block, index) => {
          const key = String(block.backendContentId);

          if (
            desktopEditorMode &&
            block.backendContentId !== selectedBlockId
          ) {
            return null;
          }

          if (block.kind !== "text") {
            const isChart =
              block.original.abstractSiteContentType === "SiteContentChart";

            const isImage =
              block.original.abstractSiteContentType === "SiteContentImage";

            const isTable =
              block.original.abstractSiteContentType === "SiteContentTableWithValues";

            const isProperties =
              block.original.abstractSiteContentType === "SiteContentProperties";

            const importedProperties = isProperties
              ? readPropertiesDraftV2(block.original)
              : null;

            const importedTable = isTable
              ? readTableDraftV2(block.original)
              : null;

            const importedImage = isImage
              ? readBackendImageDraftV2(block.original)
              : null;

            const importedChart = isChart
              ? readChartDraftV2(block.original)
              : null;

            const editingExisting =
              liveStructuredDraft?.elementId !== undefined;

            const matchingPreview =
              liveStructuredDraft?.elementId === block.backendContentId &&
              (liveStructuredDraft.kind === "chart" ||
                liveStructuredDraft.kind === "image" ||
                liveStructuredDraft.kind === "table" ||
                liveStructuredDraft.kind === "properties")
                ? liveStructuredDraft
                : null;

            const selected =
              !previewOnly &&
              selectedBlockId === block.backendContentId;

            if (!editorMode) {
              const selectable =
                desktopSelectionEnabled &&
                canMove &&
                !previewOnly &&
                !editingExisting;

              return (
                <View
                  key={key}
                  style={{
                    width: "100%",
                    minWidth: 0,
                    padding: isChart || selectable || selected ? 10 : 0,
                    borderWidth: isChart || selectable || selected ? 2 : 0,
                    borderRadius: 6,
                    borderColor: selected
                      ? editorTheme.colors.highlight
                      : "transparent",
                  }}
                >
                  <Pressable
                    testID={`backend-preview-select-${block.backendContentId}`}
                    accessibilityRole={selectable ? "button" : undefined}
                    accessibilityLabel={isChart
                      ? t("backendContent.selectChart", {
                          id: block.backendContentId,
                        })
                      : undefined}
                    accessibilityState={{
                      selected,
                      disabled: !selectable,
                    }}
                    disabled={!selectable}
                    onPress={() => {
                      if (selectable) {
                        requestDesktopSelection(
                          menuId,
                          block.backendContentId,
                        );
                      }
                    }}
                    style={{
                      width: "100%",
                      minWidth: 0,
                    }}
                  >
                    {matchingPreview ? (
                      <View style={{ gap: 8 }}>
                        <ThemedText>
                          {t("backendContent.existingChartPreview")}
                        </ThemedText>

                        {matchingPreview.content !== null ? (
                          <BackendDisplayContentV2
                            content={matchingPreview.content}
                          />
                        ) : (
                          <ThemedText accessibilityRole="alert">
                            {t("backendContent.structuredDraftInvalid")}
                          </ThemedText>
                        )}
                      </View>
                    ) : (
                      <BackendDisplayContentV2
                        content={block.original}
                      />
                    )}
                  </Pressable>
                </View>
              );
            }

            const canEditChart =
              (importedChart !== null ||
                importedImage !== null ||
                importedTable !== null || importedProperties !== null) &&
              block.original.editable === true &&
              desktopEditorMode &&
              canMove &&
              !!setLiveStructuredDraft &&
              !operationBlocked &&
              !moving &&
              !removing &&
              !pendingMove &&
              !pendingRemoval &&
              !hasLocalReorder &&
              !hasUnsavedPreview();

            return (
              <View key={key} style={{ gap: 8 }}>
                <View style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}>
                  <ThemedText style={{ fontSize: 16, fontWeight: "600" }}>
                    {
                    t(
                      isChart
                        ? (
                            importedChart?.chartType === "PieChart"
                              ? "backendContent.pieChartContent"
                              : importedChart?.chartType === "BarChart"
                              ? "backendContent.barChartContent"
                              : importedChart?.chartType === "LineChart"
                              ? "backendContent.lineChartContent"
                              : importedChart?.chartType === "TimeSeriesChart"
                              ? "backendContent.timeSeriesContent"
                              : importedChart?.chartType === "ScatterPlot"
                              ? "backendContent.scatterPlotContent"
                              : "backendContent.chartContent"
                          )
                        : block.original.abstractSiteContentType === "SiteContentImage"
                          ? "backendContent.imageContent"
                          : block.original.abstractSiteContentType === "SiteContentTableWithValues"
                            ? "backendContent.tableContent"
                            : block.original.abstractSiteContentType === "SiteContentProperties"
                              ? "backendContent.propertiesContent"
                              : "backendContent.unsupportedType"
                    )
                  }
                  </ThemedText>


                </View>

                {(isChart || isImage || isTable || isProperties) && block.original.editable !== true && (
                  <ThemedText>
                    {t("backendContent.notEditable")}
                  </ThemedText>
                )}

                {isChart && importedChart === null && (
                  <ThemedText>
                    {t("backendContent.chartImportUnsupported")}
                  </ThemedText>
                )}

                <View style={{
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                  minWidth: 0,
                  maxWidth: "100%",
                }}>
                  {(isChart || isImage || isTable || isProperties) && (
                    <ActionButton
                      icon="edit"
                      iconSize={18}
                      tooltip={t(
                        isImage
                          ? "backendContent.imageDraft.replace"
                          : isTable
                            ? "backendContent.tableDraft.title"
                            : isProperties
                              ? "backendContent.propertiesDraft.title"
                              : "backendContent.editSelectedChart"
                      )}
                      variant="secondary"
                      disabled={!canEditChart}
                      onPress={() => {
                        const imported = importedChart ?? importedImage ?? importedTable ?? importedProperties;
                        if (!canEditChart || !imported) {
                          return;
                        }

                        const session = {
                          scopeKey,
                          elementId: block.backendContentId,
                          draft: imported,
                          original: JSON.parse(
                            JSON.stringify(block.original),
                          ) as unknown,
                        };

                        setChartSaveMessage("");
                        setChartSaveLocked(false);
                        setExistingSaveDraft(null);
                        existingChartEditRef.current = session;

                        if ("chartType" in session.draft) {
                          setLiveStructuredDraft?.(menuId, {
                            kind: "chart",
                            elementId: session.elementId,
                            content: buildChartDraftV2(session.draft),
                          });
                        } else if ("entries" in session.draft) {
                          setLiveStructuredDraft?.(menuId, {
                            kind: "properties",
                            elementId: session.elementId,
                            content: buildPropertiesDraftV2(session.draft),
                          });
                        } else if ("columns" in session.draft) {
                          setLiveStructuredDraft?.(menuId, {
                            kind: "table",
                            elementId: session.elementId,
                            content: buildTableDraftV2(session.draft),
                          });
                        } else {
                          setLiveStructuredDraft?.(menuId, {
                            kind: "image",
                            elementId: session.elementId,
                            content: buildImageDraftV2(session.draft),
                          });
                        }

                        setExistingChartEdit(session);
                      }}
                    />
                  )}
                {renderMoveActions(block.backendContentId, index, true)}

                  {canMove && !removing && !moving && (
                    <ActionButton
                      icon="delete"
                      iconSize={18}
                      tooltip={t(
                        canRemoveBackendContentV2(block)
                          ? "backendContent.remove"
                          : "backendContent.removeLocked"
                      )}
                      disabled={
                        operationBlocked ||
                        !canRemoveBackendContentV2(block) ||
                        hasLocalReorder
                      }
                      variant="secondary"
                      onPress={() =>
                        requestRemoval(block.backendContentId)
                      }
                    />
                  )}
                </View>
              </View>
            );
          }

          const isHtml =
            block.original.mimeType
              .toLowerCase()
              .split(";")[0]
              .trim() === "text/html";

          const expanded = desktopEditorMode || expandedBlockId === block.backendContentId;

          return (
            <View
              key={key}
              style={editorMode ? {
                gap: 16,
                minWidth: 0,
              } : {
                gap: 12,
                padding: 10,
                borderWidth: 2,
                borderRadius: 6,
                borderColor:
                  !previewOnly &&
                  selectedBlockId === block.backendContentId
                    ? editorTheme.colors.highlight
                    : "transparent",
                backgroundColor:
                  !previewOnly &&
                  selectedBlockId === block.backendContentId
                    ? "rgba(56,132,214,0.08)"
                    : "transparent",
              }}
            >
              {editorMode ? (
                <View style={{ gap: 16 }}>
                  <View
                    style={{
                      gap: 8,
                    }}
                  >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(expanded ? "backendContent.closeText" : "backendContent.openText", { id: block.backendContentId })}
                  accessibilityState={{ expanded }}
                  testID={`backend-accordion-${block.backendContentId}`}
                  onPress={() => {
                    if (desktopEditorMode) {
                      return;
                    }

                    const next = getNextAccordionSelection(
                      expandedBlockId,
                      block.backendContentId,
                    );

                    setExpandedBlockId(next);
                    setSelectedBlockId(menuId, next);
                  }}
                  style={{
                    flex: 1,
                    minHeight: 42,
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <ThemedText style={{ fontSize: 16, fontWeight: "600" }}>
                    {desktopEditorMode ? t("backendContent.editText") : t("backendContent.textContent", { id: index + 1 })}
                  </ThemedText>
                  <ThemedText>
                    {!block.editable ? t("backendContent.locked") + "  " : ""}
                    {!desktopEditorMode && (expanded ? "▲" : "▼")}
                  </ThemedText>
                </Pressable>

                </View>

              {editorMode && (
                <View style={{ display: expanded ? "flex" : "none", gap: 12 }}>
                  {isHtml && block.editable ? (
                    <BackendTextBlockEditorV2
                      key={`${scopeKey}|${block.backendContentId}`}
                      menuId={menuId}
                      block={block}
                      desktopCompact={desktopEditorMode}
                      desktopEditRequest={
                        desktopEditRequest?.elementId === block.backendContentId
                          ? desktopEditRequest.version
                          : 0
                      }
                      onSaved={async () => {
                        await reload();
                        requestRefresh(menuId);
                      }}
                      onDraftChange={value =>
                        setLiveBlockHtml(menuId, block.backendContentId, value)
                      }
                      onEditingStateChange={desktopEditorMode
                        ? (_editing, saving, dirty) =>
                            setDesktopEditorStatus(
                              menuId,
                              block.backendContentId,
                              dirty,
                              saving,
                            )
                        : undefined}
                    />
                  ) : (
                    <ThemedText>
                      {!block.editable
                        ? t("backendContent.notEditable")
                        : t("backendContent.notHtml")}
                    </ThemedText>
                  )}
                </View>
              )}
                  </View>

                <View style={{ gap: 8 }}>

                <View style={{
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                  minWidth: 0,
                  maxWidth: "100%",
                }}>
                {desktopEditorMode && (
                  <ActionButton
                    icon="edit"
                    iconSize={18}
                    tooltip={t("backendContent.editSelectedText")}
                    variant="secondary"
                    disabled={!block.editable || !isHtml}
                    onPress={() =>
                      setDesktopEditRequest(previous => ({
                        elementId: block.backendContentId,
                        version: (previous?.version ?? 0) + 1,
                      }))
                    }
                  />
                )}
                {renderMoveActions(block.backendContentId, index, true)}

                {canMove &&
                 (desktopEditorMode || block.editable) &&
                 !removing &&
                 !moving && (
                  <ActionButton
                    icon="delete"
                    iconSize={18}
                    tooltip={!block.editable
                       ? t("backendContent.removeLocked")
                       : t("backendContent.remove")}
                    disabled={operationBlocked || (desktopEditorMode && (!block.editable || hasLocalReorder))}
                    variant="secondary"
                    onPress={() => requestRemoval(block.backendContentId)}
                  />
                )}
                </View>
              {editorMode &&
                canMove &&
                block.editable &&
                expanded &&
                !loading &&
                !moving &&
                !removing &&
                !pendingMove &&
                !pendingRemoval &&
                !hasLocalReorder &&
                !hasUnsavedPreview() && (
                  <BackendContentTransferV2
                    sourceMenuId={menuId}
                    elementId={block.backendContentId}
                    originalSource={blocks}
                    getState={getState}
                    onTransferred={(sourceId, targetId) => {
                      requestRefresh(sourceId);
                      requestRefresh(targetId);
                    }}
                  />
                )}
                </View>
                </View>
              ) : (
                !desktopSelectionEnabled && (
                  <ThemedText style={{ fontWeight: "600" }}>
                    {t("backendContent.textContent", { id: block.backendContentId })}
                  </ThemedText>
                )
              )}

              {!editorMode && (
                <Pressable
                  disabled={
                    previewOnly ||
                    !desktopSelectionEnabled ||
                    liveStructuredDraft?.elementId !== undefined
                  }
                  accessibilityRole="button"
                  accessibilityLabel={t("backendContent.selectText", { id: block.backendContentId })}
                  accessibilityState={{
                    selected: !previewOnly && selectedBlockId === block.backendContentId,
                    disabled: previewOnly || !desktopSelectionEnabled,
                  }}
                  testID={`backend-preview-select-${block.backendContentId}`}
                  onPress={() => {
                    if (
                      !previewOnly &&
                      liveStructuredDraft?.elementId === undefined
                    ) {
                      requestDesktopSelection(
                        menuId,
                        block.backendContentId,
                      );
                    }
                  }}
                  style={{ minWidth: 0, alignItems: "flex-start", alignSelf: "stretch" }}
                >
                  {isHtml ? (
                    <ContentTextBlockViewer
                      html={getLiveBlockHtml(menuId, block.backendContentId) ?? block.html}
                    />
                  ) : (
                    <ThemedText>{block.original.text}</ThemedText>
                  )}
                </Pressable>
              )}




            </View>
          );
        })}

        {!editorMode &&
          !loading &&
          ready &&
          liveStructuredDraft !== null &&
          liveStructuredDraft.elementId === undefined && (
            <View
              testID="backend-structured-draft-preview"
              style={{
                gap: 12,
                width: "100%",
                minWidth: 0,
                padding: 14,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: previewOnly
                  ? "transparent"
                  : editorTheme.colors.highlight,
              }}
            >
              <ThemedText style={{ fontWeight: "600" }}>
                {t("backendContent.structuredDraftPreview")}
              </ThemedText>

              {liveStructuredDraft.content !== null ? (
                <BackendDisplayContentV2
                  content={liveStructuredDraft.content}
                />
              ) : (
                <ThemedText accessibilityRole="alert">
                  {t("backendContent.structuredDraftInvalid")}
                </ThemedText>
              )}
            </View>
          )}

        {!editorMode && !loading && ready && liveNewHtml !== null && (
          <View style={{ gap: 10 }}>
            <ThemedText style={{ fontWeight: "600" }}>{t("backendContent.newDraftPreview")}</ThemedText>
            <ContentTextBlockViewer html={liveNewHtml} />
          </View>
        )}
          </View>
        </View>
      </View>
    </ScrollView>
  );
}