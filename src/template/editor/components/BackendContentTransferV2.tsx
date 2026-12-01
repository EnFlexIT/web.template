import React, {
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import {
  Pressable,
  View,
} from "react-native";

import { useTranslation } from "react-i18next";

import {
  ThemedText,
} from "@/template/components/design-system/themed/ThemedText";

import {
  ActionButton,
} from "@/template/components/design-system/ui-elements/ActionButton";

import {
  useAppSelector,
} from "@/template/state/store/useAppSelector";

import {
  selectCanEditInUiPreview,
} from "@/template/state/authorization/selectUiPreviewMode";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  loadBackendMenusForEditorV2,
} from "../adapters/loadBackendMenusForEditorV2";

import {
  loadBackendMenuContentFromStore,
} from "../adapters/loadBackendMenuContentFromStore";

import {
  selectBackendContentWriteContext,
} from "../adapters/updateBackendContentElementFromStore";

import type {
  BackendOrderEntry,
} from "../adapters/executeBackendContentOrderSaveV2";

import {
  executeBackendContentTransferV2,
  BackendContentTransferError,
  type ContentTransferMode,
} from "../adapters/executeBackendContentTransferV2";

import {
  moveBackendContentElementFromStoreV2,
} from "../adapters/moveBackendContentElementV2";

import {
  assignBackendContentToMenuFromStoreV2,
} from "../adapters/assignBackendContentToMenuV2";

// Keep disabled until the backend contract and UI lifecycle
// have been verified and explicitly approved.
import {
  CONTENT_TRANSFER_WRITES_ENABLED,
} from "../adapters/backendContentTransferPolicyV2";

import {
  useBackendContentOperationV2,
} from "../context/BackendContentLivePreviewContext";

import type {
  BackendContentOperationOutcome,
} from "../adapters/backendContentOperationCoordinatorV2";

interface Props {
  sourceMenuId: number;
  elementId: number;
  originalSource: readonly BackendOrderEntry[];
  getState: () => TemplateRootState;
  onTransferred?: (
    sourceMenuId: number,
    targetMenuId: number,
  ) => void;
}

interface TargetMenu {
  menuId: number;
  caption: string;
}

function validInventory(
  entries: readonly BackendOrderEntry[],
): boolean {
  const ordered = [...entries].sort(
    (a, b) => a.position - b.position,
  );

  return (
    new Set(
      ordered.map(entry => entry.backendContentId),
    ).size === ordered.length &&
    ordered.every((entry, index) =>
      Number.isSafeInteger(entry.backendContentId) &&
      entry.backendContentId > 0 &&
      entry.position === index + 1,
    )
  );
}

export function BackendContentTransferV2(props: Props) {
  const language = useAppSelector(
    state => state.language.language,
  );

  const allowed = useAppSelector(state => {
    const context = selectBackendContentWriteContext(state);

    return (
      state.backendRoles.status === "ready" &&
      selectCanEditInUiPreview(state) &&
      context.isLoggedIn &&
      context.canEdit &&
      !context.isLoggingOut &&
      !context.isSwitchingServer &&
      context.server.trim().length > 0 &&
      Number.isSafeInteger(context.authGeneration) &&
      context.authGeneration >= 0
    );
  });

  const session = useAppSelector(state =>
    JSON.stringify([
      state.api.ip,
      state.api.authGeneration,
      state.api.isLoggedIn,
      state.api.isLoggingOut,
      state.api.isSwitchingServer,
    ]),
  );

  const client = useAppSelector(
    state => state.api.dynamic_content_api_v2.defaultApi,
  );

  const clientRef = useRef({ client, version: 0 });

  if (clientRef.current.client !== client) {
    clientRef.current = {
      client,
      version: clientRef.current.version + 1,
    };
  }

  if (!allowed) return null;

  const key = JSON.stringify([
    props.sourceMenuId,
    props.elementId,
    session,
    language,
    clientRef.current.version,
    props.originalSource.map(entry => [
      entry.backendContentId,
      entry.position,
    ]),
  ]);

  return (
    <TransferPreview
      key={key}
      {...props}
      language={language}
    />
  );
}

function TransferPreview({
  sourceMenuId,
  elementId,
  originalSource,
  getState,
  onTransferred,
  language,
}: Props & { language: string }) {
  const { t } = useTranslation(["Editor"]);

  const {
    phase: operationPhase,
    available: operationAvailable,
    beginOperation,
    isOperationOwner,
    markWriteStarted,
    finishOperation,
    isOperationBlocked,
  } = useBackendContentOperationV2();

  const [open, setOpen] = useState(false);
  const [mode, setMode] =
    useState<ContentTransferMode>("move");

  const [menus, setMenus] = useState<TargetMenu[]>([]);
  const [targetId, setTargetId] = useState<number | null>(null);

  const [targetEntries, setTargetEntries] =
    useState<BackendOrderEntry[] | null>(null);

  const [position, setPosition] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const mounted = useRef(false);
  const requestVersion = useRef(0);

  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);

  const [initialContext] = useState(() => ({
    ...selectBackendContentWriteContext(getState()),
  }));

  useLayoutEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
      requestVersion.current += 1;
    };
  }, []);

  function createGuard(version: number) {
    const initial = initialContext;

    return () => {
      const state = getState();
      const current =
        selectBackendContentWriteContext(state);

      return (
        mounted.current &&
        requestVersion.current === version &&
        state.language.language === language &&
        state.backendRoles.status === "ready" &&
        selectCanEditInUiPreview(state) &&
        current.client === initial.client &&
        current.server === initial.server &&
        current.authGeneration === initial.authGeneration &&
        current.isLoggedIn &&
        current.canEdit &&
        !current.isLoggingOut &&
        !current.isSwitchingServer &&
        current.server.trim().length > 0 &&
        Number.isSafeInteger(current.authGeneration) &&
        current.authGeneration >= 0
      );
    };
  }

  function close() {
    if (saveLock.current) return;

    requestVersion.current += 1;
    setUncertain(false);

    setOpen(false);
    setLoading(false);
    setMenus([]);
    setTargetId(null);
    setTargetEntries(null);
    setError("");
    setPosition(1);
    setMode("move");
  }

  async function openPreview() {
    if (saveLock.current) return;

    setUncertain(false);

    const version = ++requestVersion.current;
    const isCurrent = createGuard(version);

    if (!isCurrent()) return;

    setOpen(true);
    setLoading(true);
    setMenus([]);
    setTargetId(null);
    setTargetEntries(null);
    setError("");

    try {
      if (
        !validInventory(originalSource) ||
        !originalSource.some(
          entry => entry.backendContentId === elementId,
        )
      ) {
        setError("contentTransfer.invalidInventory");
        return;
      }

      const inventory =
        await loadBackendMenusForEditorV2({ getState });

      if (!isCurrent()) return;

      if (!inventory.some(
        menu => menu.menuId === sourceMenuId,
      )) {
        setError("contentTransfer.sourceMissing");
        return;
      }

      setMenus(
        inventory
          .filter(menu => menu.menuId !== sourceMenuId)
          .map(menu => ({
            menuId: menu.menuId,
            caption: menu.pathCaption || menu.caption,
          })),
      );
    } catch {
      if (isCurrent()) {
        setError("contentTransfer.loadFailed");
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  async function selectTarget(menuId: number) {
    if (saveLock.current || uncertain) return;

    const version = ++requestVersion.current;
    const isCurrent = createGuard(version);

    if (
      !isCurrent() ||
      menuId === sourceMenuId ||
      !menus.some(menu => menu.menuId === menuId)
    ) return;

    setTargetId(menuId);
    setTargetEntries(null);
    setError("");
    setLoading(true);

    try {
      const result = await loadBackendMenuContentFromStore({
        menuId,
        getState,
      });

      if (!isCurrent()) return;

      const entries = result.map(entry => ({
        backendContentId: entry.backendContentId,
        position: entry.position,
      }));

      if (!validInventory(entries)) {
        setError("contentTransfer.invalidInventory");
        return;
      }

      if (entries.some(
        entry => entry.backendContentId === elementId,
      )) {
        setError("contentTransfer.duplicate");
        return;
      }

      setTargetEntries(
        entries.sort((a, b) => a.position - b.position),
      );

      setPosition(entries.length + 1);
    } catch {
      if (isCurrent()) {
        setError("contentTransfer.loadFailed");
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  async function saveTransfer() {
    if (
      !CONTENT_TRANSFER_WRITES_ENABLED ||
      isOperationBlocked() ||
      !mounted.current ||
      saveLock.current ||
      !open ||
      loading ||
      saving ||
      uncertain ||
      !!error ||
      targetId === null ||
      targetId === sourceMenuId ||
      targetEntries === null ||
      !onTransferred ||
      !validInventory(originalSource) ||
      !validInventory(targetEntries) ||
      !originalSource.some(
        entry => entry.backendContentId === elementId,
      ) ||
      targetEntries.some(
        entry => entry.backendContentId === elementId,
      ) ||
      !Number.isSafeInteger(position) ||
      position < 1 ||
      position > targetEntries.length + 1
    ) {
      return;
    }

    const destination = targetId;
    const version = ++requestVersion.current;
    const isSessionCurrent = createGuard(version);

    if (!isSessionCurrent()) return;

    const token = beginOperation(
      mode,
      [sourceMenuId, destination],
    );

    if (token === null) return;

    const isCurrent = () =>
      isSessionCurrent() &&
      isOperationOwner(token);

    let outcome: BackendContentOperationOutcome = "aborted";
    let writeStarted = false;

    saveLock.current = true;
    setSaving(true);
    setError("");

    let verified = false;

    try {
      // Verify that both menus still exist in the editor inventory.
      const menus = await loadBackendMenusForEditorV2({
        getState,
      });

      if (!isCurrent()) return;

      if (
        !menus.some(menu => menu.menuId === sourceMenuId) ||
        !menus.some(menu => menu.menuId === destination)
      ) {
        setError("contentTransfer.saveAborted");
        setTargetEntries(null);
        return;
      }

      await executeBackendContentTransferV2({
        mode,
        sourceMenuId,
        targetMenuId: destination,
        elementId,
        position,
        originalSource,
        originalTarget: targetEntries,

        load: menuId =>
          loadBackendMenuContentFromStore({
            menuId,
            getState,
          }),

        move: request => {
          if (
            !CONTENT_TRANSFER_WRITES_ENABLED ||
            !isCurrent()
          ) {
            throw new Error("Content transfer is disabled");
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

        assign: (menuId, contentId, targetPosition) => {
          if (
            !CONTENT_TRANSFER_WRITES_ENABLED ||
            !isCurrent()
          ) {
            throw new Error("Content transfer is disabled");
          }

          if (!isCurrent() || !markWriteStarted(token)) {
            throw new Error("Content operation is stale");
          }

          writeStarted = true;

          return assignBackendContentToMenuFromStoreV2({
            menuId,
            elementId: contentId,
            position: targetPosition,
            getState,
          });
        },

        isCurrent,
      });

      verified = true;

      if (!isCurrent()) {
        outcome = "uncertain";
        return;
      }

      outcome = "verified";

      setOpen(false);
      setTargetEntries(null);

      onTransferred(sourceMenuId, destination);
    } catch (cause) {
      const attemptedWrite =
        writeStarted ||
        (
          cause instanceof BackendContentTransferError &&
          cause.attemptedWrite
        );

      outcome =
        verified || attemptedWrite
          ? "uncertain"
          : "aborted";

      // Finalization must not depend on the component
      // still being mounted or the original session
      // still being active.
      if (!isCurrent()) return;

      setTargetEntries(null);

      if (verified || attemptedWrite) {
        setUncertain(true);
        setError("contentTransfer.saveUncertain");
      } else {
        setError("contentTransfer.saveAborted");
      }

      // Never retry an uncertain operation automatically.
    } finally {
      if (writeStarted && outcome === "aborted") {
        outcome = "uncertain";
      }

      // Capture session validity before releasing ownership.
      const canUpdateUi = isSessionCurrent();

      finishOperation(token, outcome);

      saveLock.current = false;

      if (canUpdateUi) {
        setSaving(false);
      }
    }
  }

  const transferDisabled =
    !CONTENT_TRANSFER_WRITES_ENABLED ||
    !operationAvailable ||
    operationPhase !== "idle" ||
    loading ||
    saving ||
    uncertain ||
    !!error ||
    targetId === null ||
    targetEntries === null ||
    !onTransferred;

  const sourcePreview = [...originalSource]
    .sort((a, b) => a.position - b.position)
    .filter(entry =>
      mode === "assign" ||
      entry.backendContentId !== elementId,
    );

  const targetPreview = targetEntries
    ? targetEntries.map(entry => entry.backendContentId)
    : [];

  if (targetEntries) {
    targetPreview.splice(position - 1, 0, elementId);
  }

  if (!open) {
    return (
      <ActionButton
        label={t("contentTransfer.open")}
        variant="secondary"
        onPress={() => void openPreview()}
      />
    );
  }

  return (
    <View
      testID="backend-content-transfer-preview"
      style={{
        gap: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: "#94a3b8",
        borderRadius: 8,
      }}
    >
      <ThemedText style={{ fontWeight: "700" }}>
        {t("contentTransfer.title", { id: elementId })}
      </ThemedText>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {(["move", "assign"] as const).map(value => (
          <ActionButton
            key={value}
            label={t(`contentTransfer.${value}`)}
            variant="secondary"
            disabled={saving || uncertain || mode === value}
            onPress={() => {
              if (!saveLock.current && !uncertain) {
                setMode(value);
              }
            }}
          />
        ))}
      </View>

      <ThemedText>
        {t("contentTransfer.source", { id: sourceMenuId })}
      </ThemedText>

      <ThemedText style={{ fontWeight: "600" }}>
        {t("contentTransfer.target")}
      </ThemedText>

      {menus.map(menu => (
        <Pressable
          key={menu.menuId}
          testID={`content-transfer-target-${menu.menuId}`}
          accessibilityRole="button"
          disabled={saving || uncertain}
          accessibilityState={{
            selected: targetId === menu.menuId,
            disabled: saving || uncertain,
          }}
          onPress={() => void selectTarget(menu.menuId)}
          style={{
            padding: 10,
            borderWidth: 1,
            borderRadius: 6,
            borderColor: targetId === menu.menuId
              ? "#2563eb"
              : "#94a3b8",
          }}
        >
          <ThemedText>
            {targetId === menu.menuId ? "✓ " : ""}
            {menu.caption}
          </ThemedText>
        </Pressable>
      ))}

      {loading && (
        <ThemedText>
          {t("contentTransfer.loading")}
        </ThemedText>
      )}

      {!!error && (
        <ThemedText accessibilityRole="alert">
          {t(error)}
        </ThemedText>
      )}

      {!loading && !error && menus.length === 0 && (
        <ThemedText>
          {t("contentTransfer.noTargets")}
        </ThemedText>
      )}

      {!loading && !saving && !error && targetEntries !== null && (
        <View style={{ gap: 10 }}>
          <ThemedText>
            {t("contentTransfer.position", { position })}
          </ThemedText>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <ActionButton
              label={t("contentTransfer.earlier")}
              variant="secondary"
              disabled={position <= 1}
              onPress={() =>
                setPosition(value => Math.max(1, value - 1))
              }
            />

            <ActionButton
              label={t("contentTransfer.later")}
              variant="secondary"
              disabled={position >= targetEntries.length + 1}
              onPress={() =>
                setPosition(value =>
                  Math.min(targetEntries.length + 1, value + 1),
                )
              }
            />
          </View>

          <ThemedText style={{ fontWeight: "600" }}>
            {t("contentTransfer.sourceAfter")}
          </ThemedText>

          {sourcePreview.map((entry, index) => (
            <ThemedText key={entry.backendContentId}>
              {index + 1}. #{entry.backendContentId}
            </ThemedText>
          ))}

          {sourcePreview.length === 0 && (
            <ThemedText>
              {t("contentTransfer.empty")}
            </ThemedText>
          )}

          <ThemedText style={{ fontWeight: "600" }}>
            {t("contentTransfer.targetAfter")}
          </ThemedText>

          {targetPreview.map((id, index) => (
            <ThemedText
              key={id}
              style={{
                fontWeight: id === elementId ? "700" : "400",
              }}
            >
              {index + 1}. #{id}
              {id === elementId ? " ←" : ""}
            </ThemedText>
          ))}

          <ThemedText>
            {t(
              mode === "move"
                ? "contentTransfer.moveInfo"
                : "contentTransfer.assignInfo",
            )}
          </ThemedText>
        </View>
      )}

      {operationPhase === "uncertain" &&
        error !== "contentTransfer.saveUncertain" && (
          <ThemedText accessibilityRole="alert">
            {t("contentTransfer.sharedUncertain")}
          </ThemedText>
        )}

      {operationPhase === "running" && !saving && (
        <ThemedText>
          {t("contentTransfer.sharedBusy")}
        </ThemedText>
      )}

      {!CONTENT_TRANSFER_WRITES_ENABLED && (
        <ThemedText>
          {t("contentTransfer.writeDisabled")}
        </ThemedText>
      )}

      <ActionButton
        label={t(
          saving
            ? "contentTransfer.saving"
            : "contentTransfer.confirm",
        )}
        disabled={transferDisabled}
        onPress={() => void saveTransfer()}
      />

      <ActionButton
        label={t("contentTransfer.close")}
        variant="secondary"
        disabled={saving}
        onPress={close}
      />
    </View>
  );
}
