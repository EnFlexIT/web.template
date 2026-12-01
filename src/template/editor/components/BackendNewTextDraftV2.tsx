import { useTranslation } from "react-i18next";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { TemplateRootState } from "@/template/state/store/templateStoreTypes";
import { createBackendTextFromStoreV2 } from "../adapters/createBackendTextFromStoreV2";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";
import { ActionButton } from "@/template/components/design-system/ui-elements/ActionButton";
import { sanitizeContentHtml } from "../utils/sanitizeContentHtml";
import { useBackendLiveContent } from "../context/BackendContentLivePreviewContext";
import { ContentTextBlockEditor } from "./ContentTextBlockEditor";

import {
  useCoordinatedTextOperationV2,
} from "../context/useCoordinatedTextOperationV2";

import {
  loadBackendMenuContentFromStore,
} from "../adapters/loadBackendMenuContentFromStore";

type Props = {
  menuId: number;
  position: number;
  getState: () => TemplateRootState;
  onSaved: () => Promise<void>;
};

/**
 * Unpublished backend text draft, rendered with the existing Tiptap editor.
 * Edits are displayed in the left viewer immediately and NEVER auto-saved.
 * Backend creation remains disabled until V2 IDs/permissions are verified.
 */
export function BackendNewTextDraftV2({
  menuId,
  position,
  getState,
  onSaved,
}: Props) {
  const { t } = useTranslation(["Editor"]);

  const operation =
    useCoordinatedTextOperationV2(menuId, getState);
  const [messageId, setMessageId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveLocked, setSaveLocked] = useState(false);
  const [message, setMessage] = useState("");
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const [html, setHtml] = useState("<p></p>");
  const { setLiveNewHtml } = useBackendLiveContent();
  const liveSetterRef = useRef(setLiveNewHtml);
  liveSetterRef.current = setLiveNewHtml;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      liveSetterRef.current(menuId, null);
    };
  }, [menuId]);

  const discard = () => {
    if (busyRef.current) return;
    setLiveNewHtml(menuId, null);
    setOpen(false);
    setHtml("<p></p>");
    setSaveLocked(false);
    setMessage("");
  };

  const save = async () => {
    if (busyRef.current || saveLocked || !open) return;

    const active = operation.start("create");

    if (!active) return;

    busyRef.current = true;
    setSaving(true);
    setMessage("");

    let createdId: number | null = null;
    let verified = false;

    try {
      createdId = await createBackendTextFromStoreV2({
        menuId,
        position,
        html,
        getState,
        isCurrent: active.isCurrent,
        onWriteStarted: active.onWriteStarted,
      });

      if (!active.isCurrent()) return;

      // Verify that the newly created content is assigned
      // to the intended menu at the expected position.
      const saved = await loadBackendMenuContentFromStore({
        menuId,
        getState,
      });

      if (!active.isCurrent()) return;

      const matches = saved.filter(
        entry => entry.backendContentId === createdId,
      );

      if (
        matches.length !== 1 ||
        matches[0].position !== position
      ) {
        throw new Error(
          "Created content assignment could not be verified",
        );
      }

      verified = true;

      setLiveNewHtml(menuId, null);
      setOpen(false);
      setHtml("<p></p>");
      setMessageId(createdId);
      setMessage("backendContent.textCreated");

      try {
        await onSaved();
      } catch {
        if (active.isCurrent()) {
          setMessage(
            "backendContent.textCreatedReloadFailed",
          );
        }
      }
    } catch {
      if (active.isCurrent()) {
        const attempted = active.hasStartedWriting();

        setSaveLocked(attempted);
        setMessageId(createdId);

        setMessage(
          attempted
            ? "backendContent.createUncertain"
            : "contentTransfer.sharedAborted",
        );
      }
    } finally {
      active.finish(verified);

      busyRef.current = false;

      if (operation.isMounted()) {
        setSaving(false);
      }
    }
  };

  return (
    <View style={{ gap: 12 }}>
      {!open ? (
        <ActionButton
          label={t("backendContent.addText")}
          onPress={() => {
            setSaveLocked(false);
            setMessage("");
            setOpen(true);
          }}
        />
      ) : (
        <View style={{ gap: 12 }}>
          <ThemedText style={{ fontWeight: "600" }}>
            {t("backendContent.newTextTitle", { id: menuId })}
          </ThemedText>
          <ThemedText>{t("backendContent.draftHint")}</ThemedText>
          <ContentTextBlockEditor
            compactToolbar
            blockId={`backend-new-${menuId}`}
            html={html}
            onChange={(_, updatedHtml) => {
              const safe = sanitizeContentHtml(updatedHtml);
              setHtml(safe);
              setLiveNewHtml(menuId, safe);
            }}
          />
          {!saveLocked && (
            <ActionButton
              label={saving ? t("backendContent.savingOnline") : t("backendContent.saveOnline")}
              disabled={saving || operation.blocked}
              onPress={() => void save()}
            />
          )}
          {!saving && (
            <ActionButton
              label={t("backendContent.discardDraft")}
              variant="secondary"
              onPress={discard}
            />
          )}
        </View>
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

      {!!message && <ThemedText>{t(message, { id: messageId })}</ThemedText>}
    </View>
  );
}
