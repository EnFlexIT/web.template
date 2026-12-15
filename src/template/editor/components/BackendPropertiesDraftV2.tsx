import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useUnistyles } from "react-native-unistyles";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";
import { ThemedTextInput } from "@/template/components/design-system/themed/ThemedTextInput";
import { ActionButton } from "@/template/components/design-system/ui-elements/ActionButton";

import { BackendDisplayContentV2 } from "./BackendDisplayContentV2";
import { useBackendLiveContent } from "../context/BackendContentLivePreviewContext";

import {
  normalizeTableDraftValue,
  TABLE_VALUE_TYPES,
  MAX_TABLE_CELL_LENGTH,
} from "../adapters/buildTableDraftV2";

import {
  buildPropertiesDraftV2,
  createPropertiesDraftV2,
  MAX_PROPERTY_ENTRIES,
  MAX_PROPERTY_KEY_LENGTH,
  type PropertiesDraft,
  type PropertyDraftEntry,
} from "../adapters/buildPropertiesDraftV2";

interface Props {
  initialDraft?: PropertiesDraft;
  saveAvailable?: boolean;
  onExistingPreviewChange?: (
    content: ReturnType<typeof buildPropertiesDraftV2>,
  ) => void;
  menuId: number;
  disabled?: boolean;
  onSaveDraftChange?: (
    draft: PropertiesDraft | null,
  ) => void;
}

export function BackendPropertiesDraftV2({
  menuId,
  disabled = false,
  initialDraft,
  saveAvailable = false,
  onExistingPreviewChange,
  onSaveDraftChange,
}: Props) {
  const { t } = useTranslation(["Editor"]);
  const { theme } = useUnistyles();

  const { setLiveStructuredDraft } =
    useBackendLiveContent();

  const [draft, setDraft] = useState<PropertiesDraft>(
    () => initialDraft ?? createPropertiesDraftV2(),
  );

  const nextId = useRef(
    Math.max(0, ...draft.entries.map(entry => entry.id)) + 1,
  );

  const content = useMemo(
    () => buildPropertiesDraftV2(draft),
    [draft],
  );

  // Forward validated local drafts to the owning editor.
  // This callback never performs persistence.
  useEffect(() => {
    onSaveDraftChange?.(
      disabled || !content ? null : draft,
    );
  }, [
    disabled,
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
    if (onExistingPreviewChange) {
      if (!disabled) onExistingPreviewChange(content);
      return;
    }

    setLiveStructuredDraft?.(
      menuId,
      disabled
        ? null
        : { kind: "properties", content },
    );
  }, [
    menuId,
    content,
    disabled,
    onExistingPreviewChange,
    setLiveStructuredDraft,
  ]);

  useEffect(() => {
    return () => {
      if (!onExistingPreviewChange) {
        setLiveStructuredDraft?.(menuId, null);
      }
    };
  }, [menuId, setLiveStructuredDraft, onExistingPreviewChange]);

  const tr = (key: string) =>
    t(`backendContent.propertiesDraft.${key}`);

  const updateEntry = (
    id: number,
    patch: Partial<
      Pick<PropertyDraftEntry,
        "key" | "value" | "valueType">
    >,
  ) => {
    if (disabled) return;

    setDraft(current => ({
      entries: current.entries.map(entry =>
        entry.id === id
          ? { ...entry, ...patch }
          : entry,
      ),
    }));
  };

  const addEntry = () => {
    if (disabled) return;

    const id = nextId.current++;

    setDraft(current =>
      current.entries.length >= MAX_PROPERTY_ENTRIES
        ? current
        : {
            entries: [
              ...current.entries,
              {
                id,
                key: "",
                value: "",
                valueType: "STRING",
              },
            ],
          },
    );
  };

  const removeEntry = (id: number) => {
    if (disabled) return;

    setDraft(current => ({
      entries: current.entries.filter(
        entry => entry.id !== id,
      ),
    }));
  };

  const field = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    testID: string,
    maxLength: number,
    invalid = false,
  ) => (
    <View style={{
      gap: 4,
      flexGrow: 1,
      minWidth: 0,
    }}>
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
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderWidth: invalid ? 2 : 1,
          borderColor: invalid
            ? "#d97706"
            : theme.colors.border,
          borderRadius: 6,
          backgroundColor: theme.colors.card,
          color: theme.colors.text,
        }}
      />
    </View>
  );

  return (
    <View
      testID="backend-properties-draft"
      style={{ gap: 12, width: "100%", minWidth: 0 }}
    >
      <ThemedText style={{
        fontSize: 17,
        fontWeight: "600",
      }}>
        {tr("title")}
      </ThemedText>

      <ThemedText>{tr("localHint")}</ThemedText>

      {draft.entries.map((entry, index) => {
        const key = entry.key.trim();

        const invalidKey =
          !key ||
          draft.entries.some(other =>
            other.id !== entry.id &&
            other.key.trim() === key,
          );

        const invalidValue =
          normalizeTableDraftValue(
            entry.value,
            entry.valueType,
          ) === null;

        return (
          <View
            key={entry.id}
            style={{
              gap: 8,
              padding: 8,
              borderWidth: 1,
              borderRadius: 6,
              borderColor: theme.colors.border,
            }}
          >
            <ThemedText style={{ fontWeight: "600" }}>
              {t("backendContent.propertiesDraft.entry", {
                index: index + 1,
              })}
            </ThemedText>

            {field(
              tr("key"),
              entry.key,
              value => updateEntry(
                entry.id,
                { key: value },
              ),
              `property-key-${entry.id}`,
              MAX_PROPERTY_KEY_LENGTH,
              invalidKey,
            )}

            {invalidKey && (
              <ThemedText accessibilityRole="alert">
                {tr("invalidKey")}
              </ThemedText>
            )}

            <View style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 4,
            }}>
              {TABLE_VALUE_TYPES.map(type => (
                <View
                  key={type}
                  style={{
                    flexBasis: 65,
                    flexGrow: 1,
                  }}
                >
                  <ActionButton
                    label={type}
                    size="xs"
                    variant={
                      entry.valueType === type
                        ? "primary"
                        : "secondary"
                    }
                    disabled={disabled}
                    onPress={() =>
                      updateEntry(entry.id, {
                        valueType: type,
                      })
                    }
                  />
                </View>
              ))}
            </View>

            {entry.valueType === "BOOLEAN" ? (
              <View style={{ gap: 4 }}>
                <ThemedText>{tr("value")}</ThemedText>

                <View style={{
                  flexDirection: "row",
                  gap: 6,
                }}>
                  {["true", "false"].map(value => (
                    <View key={value} style={{ flex: 1 }}>
                      <ActionButton
                        label={tr(value)}
                        size="xs"
                        variant={
                          entry.value.trim().toLowerCase()
                            === value
                            ? "primary"
                            : "secondary"
                        }
                        disabled={disabled}
                        onPress={() =>
                          updateEntry(entry.id, { value })
                        }
                      />
                    </View>
                  ))}
                </View>
              </View>
            ) : field(
              tr("value"),
              entry.value,
              value => updateEntry(entry.id, { value }),
              `property-value-${entry.id}`,
              MAX_TABLE_CELL_LENGTH,
              invalidValue,
            )}

            {invalidValue && (
              <ThemedText accessibilityRole="alert">
                {tr("invalidValue")}
              </ThemedText>
            )}

            <ActionButton
              label={tr("remove")}
              size="xs"
              variant="secondary"
              disabled={disabled}
              onPress={() => removeEntry(entry.id)}
            />
          </View>
        );
      })}

      <ActionButton
        label={tr("add")}
        size="sm"
        disabled={
          disabled ||
          draft.entries.length >= MAX_PROPERTY_ENTRIES
        }
        onPress={addEntry}
      />

      {content === null ? (
        <ThemedText accessibilityRole="alert">
          {tr("invalid")}
        </ThemedText>
      ) : setLiveStructuredDraft ? (
        <ThemedText>{tr("previewWorkspace")}</ThemedText>
      ) : (
        <BackendDisplayContentV2 content={content} />
      )}

      {!saveAvailable && <ThemedText>{tr("saveUnavailable")}</ThemedText>}
    </View>
  );
}