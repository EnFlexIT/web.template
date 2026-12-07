import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useUnistyles } from "react-native-unistyles";
import { ThemedTextInput } from "@/template/components/design-system/themed/ThemedTextInput";
import { useBackendLiveContent } from "../context/BackendContentLivePreviewContext";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";
import { ActionButton } from "@/template/components/design-system/ui-elements/ActionButton";

import { BackendDisplayContentV2 } from "./BackendDisplayContentV2";

import {
  buildChartDraftV2,
  createChartDraftV2,
  MAX_CHART_DRAFT_POINTS,
  type ChartDraft,
  type ChartDraftType,
  type ChartDraftXType,
} from "../adapters/buildChartDraftV2";

type ChartPreviewContent =
  ReturnType<typeof buildChartDraftV2>;

type Props = {
  menuId: number;
  disabled?: boolean;
  saving?: boolean;
  saveAvailable?: boolean;
  onSaveDraftChange?: (
    draft: ChartDraft | null,
  ) => void;
} & (
  | {
      chartType: ChartDraftType;
      initialDraft?: never;
      onExistingPreviewChange?: never;
    }
  | {
      chartType: ChartDraftType;
      initialDraft: ChartDraft;
      onExistingPreviewChange: (
        content: ChartPreviewContent,
      ) => void;
    }
);

export function BackendChartDraftV2({
  chartType,
  menuId,
  disabled = false,
  saving = false,
  saveAvailable = false,
  initialDraft,
  onExistingPreviewChange,
  onSaveDraftChange,
}: Props) {
  const { t } = useTranslation(["Editor"]);
  const { theme } = useUnistyles();
  const { setLiveStructuredDraft } = useBackendLiveContent();

  const existingMode = initialDraft !== undefined;

  const [draft, setDraft] = useState<ChartDraft>(() => {
    if (!initialDraft) {
      return createChartDraftV2(chartType);
    }

    return {
      ...initialDraft,
      points: initialDraft.points.map(point => ({
        ...point,
      })),
    };
  });

  const nextId = useRef(
    Math.max(
      0,
      ...draft.points.map(point => point.id),
    ) + 1,
  );

  const content = useMemo(
    () => buildChartDraftV2(draft),
    [draft],
  );

  // Forward validated local drafts to the owning editor.
  // This callback never performs persistence.
  useEffect(() => {
    onSaveDraftChange?.(
      (disabled && !saving) || !content ? null : draft,
    );
  }, [
    disabled,
    saving,
    content,
    draft,
    onSaveDraftChange,
  ]);

  useEffect(() => {
    return () => {
      onSaveDraftChange?.(null);
    };
  }, [menuId, onSaveDraftChange]);

  useEffect(() => {
    if (existingMode) {
      onExistingPreviewChange?.(
        disabled && !saving ? null : content,
      );

      return;
    }

    if (!disabled || saving) {
      setLiveStructuredDraft?.(menuId, {
        kind: "chart",
        content,
      });
    } else {
      setLiveStructuredDraft?.(menuId, null);
    }
  }, [
    menuId,
    content,
    disabled,
    saving,
    existingMode,
    onExistingPreviewChange,
    setLiveStructuredDraft,
  ]);

  useEffect(() => {
    return () => {
      // The parent owns the existing element preview lifecycle.
      if (!existingMode) {
        setLiveStructuredDraft?.(menuId, null);
      }
    };
  }, [
    menuId,
    existingMode,
    onExistingPreviewChange,
    setLiveStructuredDraft,
  ]);

  const tr = (key: string) =>
    t(`backendContent.chartDraft.${key}`);

  const update = (patch: Partial<ChartDraft>) => {
    if (disabled) return;

    setDraft(current => ({ ...current, ...patch }));
  };

  const changeXType = (xType: ChartDraftXType) => {
    if (disabled || xType === draft.xType) return;

    setDraft(current => ({
      ...current,
      xType,
      points: current.points.map(point => ({
        ...point,
        x: "",
      })),
    }));
  };

  const updatePoint = (
    id: number,
    field: "x" | "y",
    value: string,
  ) => {
    if (disabled) return;

    setDraft(current => ({
      ...current,
      points: current.points.map(point =>
        point.id === id
          ? { ...point, [field]: value }
          : point,
      ),
    }));
  };

  const addPoint = () => {
    if (disabled) return;

    const id = nextId.current++;

    setDraft(current =>
      current.points.length >= MAX_CHART_DRAFT_POINTS
        ? current
        : {
            ...current,
            points: [
              ...current.points,
              { id, x: "", y: "0" },
            ],
          },
    );
  };

  const removePoint = (id: number) => {
    if (disabled) return;

    setDraft(current =>
      current.points.length <= 1
        ? current
        : {
            ...current,
            points: current.points.filter(
              point => point.id !== id,
            ),
          },
    );
  };

  const field = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    testID: string,
    maxLength = 200,
  ) => (
    <View style={{ gap: 5, flexGrow: 1, minWidth: 0 }}>
      <ThemedText>{label}</ThemedText>
      <ThemedTextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        editable={!disabled}
        onChangeText={onChangeText}
        maxLength={maxLength}
        autoCapitalize="none"
        style={{
          minHeight: 30,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 6,
          paddingHorizontal: 10,
          paddingVertical: 4,
          backgroundColor: theme.colors.card,
          color: theme.colors.text,
        }}
      />
    </View>
  );

  const flexibleXType =
    chartType === "BarChart" ||
    chartType === "LineChart";

  const xLabel =
    draft.xType === "Category"
      ? tr("category")
      : draft.xType === "Numeric"
        ? tr("xValue")
        : tr("dateTime");

  return (
    <View
      testID="backend-chart-draft"
      style={{ gap: 12, width: "100%", minWidth: 0 }}
    >
      <ThemedText style={{
        fontSize: 17,
        fontWeight: "600",
      }}>
        {tr(existingMode ? "existingTitle" : "title")}
      </ThemedText>

      <ThemedText>
        {tr(existingMode ? "existingHint" : "localHint")}
      </ThemedText>

      {field(
        tr("chartTitle"),
        draft.title,
        value => update({ title: value }),
        "chart-draft-title",
      )}

      {field(
        tr("seriesLabel"),
        draft.seriesLabel,
        value => update({ seriesLabel: value }),
        "chart-draft-series",
      )}

      <ActionButton
        label={
          draft.showLegend
            ? tr("hideLegend")
            : tr("showLegend")
        }
        variant="secondary"
        disabled={disabled}
        onPress={() =>
          update({ showLegend: !draft.showLegend })
        }
      />

      {flexibleXType && (
        <View style={{ gap: 6 }}>
          <ThemedText>{tr("xType")}</ThemedText>

          <ActionButton
            label={tr("category")}
            disabled={disabled}
            variant={
              draft.xType === "Category"
                ? "primary"
                : "secondary"
            }
            onPress={() => changeXType("Category")}
          />

          <ActionButton
            label={tr("xValue")}
            disabled={disabled}
            variant={
              draft.xType === "Numeric"
                ? "primary"
                : "secondary"
            }
            onPress={() => changeXType("Numeric")}
          />
        </View>
      )}

      <ThemedText style={{ fontWeight: "600" }}>
        {tr("points")}
      </ThemedText>

      {draft.xType === "DateTime" && (
        <ThemedText>{tr("dateHint")}</ThemedText>
      )}

      {draft.points.map(point => (
        <View
          key={point.id}
          style={{
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: 8,
            padding: 6,
            gap: 8,
          }}
        >
          <View style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
          }}>
            <View style={{
              flexBasis: 110,
              flexGrow: 1,
              minWidth: 0,
            }}>
              {field(
                xLabel,
                point.x,
                value => updatePoint(
                  point.id, "x", value,
                ),
                `chart-draft-x-${point.id}`,
              )}
            </View>

            <View style={{
              flexBasis: 90,
              flexGrow: 1,
              minWidth: 0,
            }}>
              {field(
                tr("yValue"),
                point.y,
                value => updatePoint(
                  point.id, "y", value,
                ),
                `chart-draft-y-${point.id}`,
                64,
              )}
            </View>
          </View>

          <ActionButton
            label={tr("removePoint")}
            size="xs"
            variant="secondary"
            disabled={
              disabled || draft.points.length <= 1
            }
            onPress={() => removePoint(point.id)}
          />
        </View>
      ))}

      <ActionButton
        label={tr("addPoint")}
        size="sm"
        variant="secondary"
        disabled={
          disabled ||
          draft.points.length >= MAX_CHART_DRAFT_POINTS
        }
        onPress={addPoint}
      />

      {!content && (
        <ThemedText accessibilityRole="alert">
          {tr("invalid")}
        </ThemedText>
      )}

      {content && (
        (existingMode || setLiveStructuredDraft) ? (
          <ThemedText>{tr("previewWorkspace")}</ThemedText>
        ) : (
          <BackendDisplayContentV2 content={content} />
        )
      )}

      {!saveAvailable && (
        <ThemedText>{tr("saveUnavailable")}</ThemedText>
      )}
    </View>
  );
}