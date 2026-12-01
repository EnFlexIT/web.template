import { useTranslation } from "react-i18next";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useStore } from "react-redux";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  useAppSelector,
} from "@/template/state/store/useAppSelector";

import {
  selectBackendContentWriteContext,
} from "../adapters/updateBackendContentElementFromStore";

import {
  saveBackendTextWithConflictCheck,
} from "../adapters/saveBackendTextWithConflictCheck";

import type {
  BackendEditorTextBlockV2,
} from "../adapters/mapBackendContentToEditorV2";

import {
  ContentTextBlockEditor,
} from "./ContentTextBlockEditor";

import {
  ActionButton,
} from "@/template/components/design-system/ui-elements/ActionButton";

import {
  ThemedText,
} from "@/template/components/design-system/themed/ThemedText";

import {
  useCoordinatedTextOperationV2,
} from "../context/useCoordinatedTextOperationV2";

export interface BackendTextBlockEditorV2Props {
  menuId: number;
  block: BackendEditorTextBlockV2;
  onSaved?: () => Promise<void> | void;
  onDraftChange?: (html: string | null) => void;
  desktopCompact?: boolean;
  desktopEditRequest?: number;
  onEditingStateChange?: (editing: boolean, saving: boolean, dirty: boolean) => void;
}

/**
 * Backend text editor.
 * Not connected to navigation or local draft storage.
 */
export function BackendTextBlockEditorV2({
  menuId,
  block,
  onSaved,
  onDraftChange,
  onEditingStateChange,
  desktopCompact = false,
  desktopEditRequest = 0,
}: BackendTextBlockEditorV2Props) {
  const { t } = useTranslation(["Editor"]);
  const store = useStore();

  const getState = () =>
    store.getState() as TemplateRootState;

  const operation =
    useCoordinatedTextOperationV2(menuId, getState);

  const saveBusyRef = useRef(false);

  const canWrite = useAppSelector(state => {
    const context = selectBackendContentWriteContext(state);

    return (
      context.isLoggedIn &&
      context.canEdit &&
      !context.isSwitchingServer &&
      !context.isLoggingOut &&
      context.server.length > 0
    );
  });

  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  const [editing, setEditing] = useState(false);
  const [html, setHtml] = useState(block.html);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const onEditingStateChangeRef = useRef(onEditingStateChange);
  onEditingStateChangeRef.current = onEditingStateChange;

  const dirty = editing && html !== block.html;

  useEffect(() => {
    onEditingStateChangeRef.current?.(editing, saving, dirty);
  }, [editing, saving, dirty]);

  useEffect(() => {
    return () => onDraftChangeRef.current?.(null);
  }, [block.backendContentId]);

  useEffect(() => {
    setHtml(block.html);
    setEditing(false);
    setMessage("");
  }, [block.backendContentId]);

  const isHtmlContent =
    block.original.mimeType.toLowerCase().split(";")[0].trim() ===
    "text/html";

  const allowed =
    block.editable &&
    canWrite &&
    isHtmlContent;

  const lastDesktopEditRequestRef = useRef(desktopEditRequest);

  useEffect(() => {
    if (
      !desktopCompact ||
      desktopEditRequest === lastDesktopEditRequestRef.current
    ) {
      return;
    }

    lastDesktopEditRequestRef.current = desktopEditRequest;

    if (!allowed || editing || saving) {
      return;
    }

    setHtml(block.html);
    setMessage("");
    setEditing(true);
  }, [
    desktopCompact,
    desktopEditRequest,
    allowed,
    editing,
    saving,
    block.html,
  ]);

  const save = async () => {
    if (
      !allowed ||
      saving ||
      !editing ||
      saveBusyRef.current
    ) {
      return;
    }

    const active = operation.start("update");

    if (!active) return;

    saveBusyRef.current = true;

    let verified = false;

    setSaving(true);
    setMessage("");

    try {
      await saveBackendTextWithConflictCheck({
        elementId: block.backendContentId,
        original: block.original,
        html,
        getState,
        isCurrent: active.isCurrent,
        onWriteStarted: active.onWriteStarted,
        verifyAfterWrite: true,
      });

      verified = true;

      if (!active.isCurrent()) return;

      setEditing(false);
      onDraftChange?.(null);

      if (onSaved) {
        try {
          await onSaved();

          if (active.isCurrent()) {
            setMessage("backendContent.textSavedReloaded");
          }
        } catch {
          if (active.isCurrent()) {
            setMessage("backendContent.textSavedReloadFailed");
          }
        }
      } else {
        setMessage("backendContent.textSaved");
      }
    } catch {
      if (active.isCurrent()) {
        setMessage(
          active.hasStartedWriting()
            ? "backendContent.textSaveUncertain"
            : "contentTransfer.sharedAborted",
        );
      }
    } finally {
      active.finish(verified);

      saveBusyRef.current = false;

      if (operation.isMounted()) {
        setSaving(false);
      }
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {!desktopCompact && (
        <ThemedText style={{ fontWeight: "600" }}>
          {t("backendContent.textBlockTitle", { id: block.backendContentId })}
        </ThemedText>
      )}

      {!allowed && (
        <ThemedText>{t("backendContent.editDenied")}</ThemedText>
      )}

      {allowed && !editing && !desktopCompact && (
        <ActionButton
          label={desktopCompact ? undefined : t("backendContent.editText")}
          icon={desktopCompact ? "edit" : undefined}
          iconSize={18}
          tooltip={desktopCompact ? t("backendContent.editSelectedText") : undefined}
          onPress={() => {
            setHtml(block.html);
            setMessage("");
            setEditing(true);
          }}
        />
      )}

      {allowed && editing && (
        <>
          <ContentTextBlockEditor
            compactToolbar
            blockId={String(block.backendContentId)}
            html={html}
            onChange={(_, updatedHtml) => {
              setHtml(updatedHtml);
              onDraftChange?.(updatedHtml);
            }}
          />

          <View style={{ flexDirection: "row", gap: 12 }}>
            <ActionButton
              label={saving ? t("backendContent.saving") : t("backendContent.saveBackend")}
              disabled={saving || operation.blocked}
              onPress={save}
            />

            {!saving && (
              <ActionButton
                label={t("backendContent.discard")}
                variant="secondary"
                onPress={() => {
                  setHtml(block.html);
                  onDraftChange?.(null);
                  setEditing(false);
                  setMessage("");
                }}
              />
            )}
          </View>
        </>
      )}

      {operation.phase === "uncertain" && (
        <ThemedText accessibilityRole="alert">
          {t("contentTransfer.sharedUncertain")}
        </ThemedText>
      )}

      {operation.phase === "running" && !saving && (
        <ThemedText>
          {t("contentTransfer.sharedBusy")}
        </ThemedText>
      )}

      {!!message && (
        <ThemedText>{t(message)}</ThemedText>
      )}
    </View>
  );
}