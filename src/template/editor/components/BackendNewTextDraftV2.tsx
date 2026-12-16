import { Infobox } from "@/template/components/design-system/ui-elements/Infobox";
import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import type { TemplateRootState } from "@/template/state/store/templateStoreTypes";
import { createBackendTextFromStoreV2 } from "../adapters/createBackendTextFromStoreV2";

import {
  createBackendStructuredContentV2,
  StructuredCreateErrorV2,
  canCreateStructuredContentLocallyV2,
  canCreateStructuredTargetLocallyV2,
} from "../adapters/createBackendStructuredContentV2";

import type {
  StructuredContentDraftV2,
} from "../adapters/buildStructuredContentCreateRequestV2";

import {
  buildStructuredContentCreateRequestV2,
} from "../adapters/buildStructuredContentCreateRequestV2";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";
import { ActionButton } from "@/template/components/design-system/ui-elements/ActionButton";
import { sanitizeContentHtml } from "../utils/sanitizeContentHtml";
import { useBackendLiveContent } from "../context/BackendContentLivePreviewContext";
import { ContentTextBlockEditor } from "./ContentTextBlockEditor";
import { BackendChartDraftV2 } from "./BackendChartDraftV2";
import { BackendTableDraftV2 } from "./BackendTableDraftV2";
import { BackendImageDraftV2 } from "./BackendImageDraftV2";
import { BackendPropertiesDraftV2 } from "./BackendPropertiesDraftV2";

import {
  useCoordinatedTextOperationV2,
} from "../context/useCoordinatedTextOperationV2";

import {
  loadBackendMenuContentFromStore,
} from "../adapters/loadBackendMenuContentFromStore";

const CONTENT_TYPES = [
  "text",
  "chart",
  "table",
  "image",
  "properties",
] as const;

type ContentType = typeof CONTENT_TYPES[number];

const CHART_TYPES = [
  "PieChart",
  "BarChart",
  "LineChart",
  "TimeSeriesChart",
  "ScatterPlot",
] as const;

type ChartType = typeof CHART_TYPES[number];

type Props = {
  enableContentSelection?: boolean;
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
  enableContentSelection = false,
}: Props) {
  const { t } = useTranslation(["Editor"]);

  const operation =
    useCoordinatedTextOperationV2(menuId, getState);
  const [messageId, setMessageId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const [selectedType, setSelectedType] =
    useState<ContentType | null>(null);
  const [selectedChart, setSelectedChart] =
    useState<ChartType | null>(null);
  const [structuredInput, setStructuredInput] =
    useState<StructuredContentDraftV2 | null>(null);

  const handleChartDraft = useCallback(
    (draft: Extract<
      StructuredContentDraftV2,
      { kind: "chart" }
    >["draft"] | null) => {
      setStructuredInput(previous =>
        draft
          ? { kind: "chart", draft }
          : previous?.kind === "chart"
            ? null
            : previous,
      );
    },
    [],
  );

  const handleTableDraft = useCallback(
    (draft: Extract<
      StructuredContentDraftV2,
      { kind: "table" }
    >["draft"] | null) => {
      setStructuredInput(previous =>
        draft
          ? { kind: "table", draft }
          : previous?.kind === "table"
            ? null
            : previous,
      );
    },
    [],
  );

  const handleImageDraft = useCallback(
    (draft: Extract<
      StructuredContentDraftV2,
      { kind: "image" }
    >["draft"] | null) => {
      setStructuredInput(previous =>
        draft
          ? { kind: "image", draft }
          : previous?.kind === "image"
            ? null
            : previous,
      );
    },
    [],
  );

  const handlePropertiesDraft = useCallback(
    (draft: Extract<
      StructuredContentDraftV2,
      { kind: "properties" }
    >["draft"] | null) => {
      setStructuredInput(previous =>
        draft
          ? { kind: "properties", draft }
          : previous?.kind === "properties"
            ? null
            : previous,
      );
    },
    [],
  );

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

  const resetSelection = () => {
    setStructuredInput(null);
    setSelectionOpen(false);
    setSelectedType(null);
    setSelectedChart(null);
  };

  const startTextDraft = () => {
    if (busyRef.current || operation.blocked) return;
    resetSelection();
    setSaveLocked(false);
    setMessage("");
    setOpen(true);
  };

  const selectContentType = (type: ContentType) => {
    if (busyRef.current || operation.blocked) return;

    if (type === "text") {
      startTextDraft();
      return;
    }

    setSelectedType(type);
    setSelectedChart(null);
  };

  const discard = () => {
    if (busyRef.current) return;
    setLiveNewHtml(menuId, null);
    setOpen(false);
    setHtml("<p></p>");
    setSaveLocked(false);
    setMessage("");
  };

  const structuredEditorSelected =
    selectedType === "table" ||
    selectedType === "image" ||
    selectedType === "properties" ||
    (
      selectedType === "chart" &&
      selectedChart !== null
    );

  const matchingStructuredInput =
    structuredInput &&
    structuredInput.kind === selectedType &&
    (
      structuredInput.kind !== "chart" ||
      structuredInput.draft.chartType === selectedChart
    )
      ? structuredInput
      : null;

  const structuredWriteAvailable =
    (selectedType === "image" || selectedType === "table" || selectedType === "properties")
      ? canCreateStructuredTargetLocallyV2(
          menuId,
          getState().api?.ip,
        )
      : selectedType === "chart" &&
        canCreateStructuredContentLocallyV2(
          menuId,
          getState().api?.ip,
          selectedChart,
        );

  const structuredValid =
    matchingStructuredInput !== null &&
    buildStructuredContentCreateRequestV2({
      menuId,
      position,
      input: matchingStructuredInput,
    }).ok;

  const saveStructured = async () => {
    if (
      !structuredWriteAvailable ||
      !matchingStructuredInput ||
      !structuredValid ||
      busyRef.current ||
      saving ||
      saveLocked ||
      operation.blocked ||
      !selectionOpen ||
      !structuredEditorSelected
    ) {
      return;
    }

    const active = operation.start("create");

    if (!active) return;

    busyRef.current = true;
    setSaving(true);
    setMessage("");
    setMessageId(null);

    let createdId: number | null = null;
    let verified = false;

    try {
      createdId =
        await createBackendStructuredContentV2({
          menuId,
          position,
          input: matchingStructuredInput,
          getState,
          isCurrent: active.isCurrent,
          onWriteStarted: active.onWriteStarted,
        });

      if (!active.isCurrent()) return;

      verified = true;

      resetSelection();

      setMessageId(createdId);
      setMessage("backendContent.structuredSave.created");

      try {
        await onSaved();
      } catch {
        if (active.isCurrent()) {
          setMessage(
            "backendContent.structuredSave.reloadFailed",
          );
        }
      }
    } catch (error) {
      if (active.isCurrent()) {
        const attempted =
          active.hasStartedWriting() ||
          (
            error instanceof StructuredCreateErrorV2 &&
            error.writeAttempted
          );

        setSaveLocked(attempted);
        setMessageId(createdId);

        if (attempted) {
          setMessage("backendContent.createUncertain");
        } else if (
          error instanceof StructuredCreateErrorV2
        ) {
          setMessage(
            `backendContent.structuredSave.errors.${error.code}`,
          );
        } else {
          setMessage(
            "backendContent.structuredSave.errors.requestFailed",
          );
        }
      }
    } finally {
      active.finish(verified);
      busyRef.current = false;

      if (operation.isMounted()) {
        setSaving(false);
      }
    }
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
        enableContentSelection ? (
          <View style={{ gap: 12 }}>
            {!selectionOpen ? (
              <ActionButton
                label={t("backendContent.contentSelection.add")}
                icon="plus"
                disabled={operation.blocked}
                onPress={() => {
                  if (busyRef.current || operation.blocked) return;

                  setStructuredInput(null);
                  setSaveLocked(false);
                  setMessage("");
                  setMessageId(null);
                  setSelectedType(null);
                  setSelectedChart(null);
                  setSelectionOpen(true);
                }}
              />
            ) : (
              <View style={{ gap: 12 }}>
                <ThemedText style={{ fontWeight: "600" }}>
                  {t("backendContent.contentSelection.title")}
                </ThemedText>

                {selectedType === null && (
                  <View style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                  }}>
                    {CONTENT_TYPES.map(type => (
                      <View
                        key={type}
                        style={{
                          flexBasis: 140,
                          flexGrow: 1,
                          minWidth: 0,
                        }}
                      >
                        <ActionButton
                          label={t(
                            `backendContent.contentSelection.types.${type}`,
                          )}
                          disabled={operation.blocked}
                          variant="secondary"
                          onPress={() => selectContentType(type)}
                        />
                      </View>
                    ))}
                  </View>
                )}

                {selectedType !== null && (
                  <ThemedText style={{ fontWeight: "600" }}>
                    {t(
                      `backendContent.contentSelection.types.${selectedType}`,
                    )}
                  </ThemedText>
                )}

                {selectedType === "chart" && (
                  <View style={{ gap: 8 }}>
                    <ThemedText>
                      {t("backendContent.contentSelection.chartTitle")}
                    </ThemedText>
                    <View style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      gap: 6,
                    }}>
                    {CHART_TYPES.map(type => (
                      <View
                        key={type}
                        style={{
                          flexBasis: 135,
                          flexGrow: 1,
                          minWidth: 0,
                        }}
                      >
                      <ActionButton
                        size="xs"
                        label={t(
                          `backendContent.contentSelection.charts.${type}`,
                        )}
                        variant={
                          selectedChart === type
                            ? "primary"
                            : "secondary"
                        }
                        disabled={operation.blocked}
                        onPress={() => {
                          if (
                            !operation.blocked &&
                            !busyRef.current &&
                            selectedChart !== type
                          ) {
                            setStructuredInput(null);
                            setSelectedChart(type);
                          }
                        }}
                      />
                      </View>
                    ))}
                    </View>
                    {selectedChart !== null && (
                      <ThemedText style={{ fontWeight: "600" }}>
                        {t("backendContent.contentSelection.selected", {
                          type: t(
                            `backendContent.contentSelection.charts.${selectedChart}`,
                          ),
                        })}
                      </ThemedText>
                    )}
                  </View>
                )}

                {selectedType === "chart" &&
                  selectedChart !== null && (
                  <BackendChartDraftV2
                    key={selectedChart}
                    chartType={selectedChart}
                    menuId={menuId}
                    disabled={operation.blocked || saving}
                    saving={saving}
                    saveAvailable={structuredWriteAvailable}
                    onSaveDraftChange={handleChartDraft}
                  />
                )}

                {selectedType === "table" && (
                  <BackendTableDraftV2
                    saveAvailable={structuredWriteAvailable}
                    key={`table-${menuId}`}
                    menuId={menuId}
                    disabled={operation.blocked || saving}
                    onSaveDraftChange={handleTableDraft}
                  />
                )}

                {selectedType === "image" && (
                  <BackendImageDraftV2
                      saveAvailable={structuredWriteAvailable}
                    key={`image-${menuId}`}
                    menuId={menuId}
                    disabled={operation.blocked || saving}
                    onSaveDraftChange={handleImageDraft}
                  />
                )}

                {selectedType === "properties" && (
                  <BackendPropertiesDraftV2
                    saveAvailable={structuredWriteAvailable}
                    key={`properties-${menuId}`}
                    menuId={menuId}
                    disabled={operation.blocked || saving}
                    onSaveDraftChange={handlePropertiesDraft}
                  />
                )}

                {structuredEditorSelected && (
                  <View style={{ gap: 8 }}>
                    <ActionButton
                      label={
                        saving
                          ? t("backendContent.savingOnline")
                          : t("backendContent.saveOnline")
                      }
                      disabled={
                        !structuredWriteAvailable ||
                        !structuredValid ||
                        operation.blocked ||
                        saving ||
                        saveLocked
                      }
                      onPress={() => void saveStructured()}
                    />

                    {!structuredWriteAvailable && (
                      <ThemedText>
                        {t("backendContent.structuredSave.disabled")}
                      </ThemedText>
                    )}

                    {structuredWriteAvailable &&
                      !structuredValid &&
                      !saving && (
                        <ThemedText>
                          {t("backendContent.structuredSave.invalid")}
                        </ThemedText>
                    )}
                  </View>
                )}

                {selectedType !== null && (
                  <ActionButton
                    disabled={saving}
                    label={t("backendContent.contentSelection.back")}
                    variant="secondary"
                    onPress={() => {
                      if (busyRef.current) return;
                      setStructuredInput(null);
                      setSelectedType(null);
                      setSelectedChart(null);
                    }}
                  />
                )}

                <ActionButton
                  label={t("backendContent.contentSelection.cancel")}
                  variant="secondary"
                  disabled={saving}
                  onPress={() => {
                    if (!busyRef.current) {
                      resetSelection();
                    }
                  }}
                />
              </View>
            )}
          </View>
        ) : (
          <ActionButton
            label={t("backendContent.addText")}
            disabled={operation.blocked}
            onPress={startTextDraft}
          />
        )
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

      {!!message && <View
          testID="backend-create-notification"
          accessibilityRole="alert"
          style={{ width: "100%" }}
        >
          <Infobox
            title={t(message, { id: messageId })}
            tone={
              [
                "backendContent.structuredSave.created",
                "backendContent.textCreated",
              ].includes(message)
                ? "success"
                : /uncertain|reloadFailed|conflict/i.test(message)
                  ? "warning"
                  : "danger"
            }
          />
        </View>}
    </View>
  );
}
