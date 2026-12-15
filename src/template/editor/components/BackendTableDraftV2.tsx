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
  buildTableDraftV2,
  createTableDraftV2,
  defaultTableValue,
  normalizeTableDraftValue,
  TABLE_VALUE_TYPES,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  MAX_TABLE_CELL_LENGTH,
  type TableDraft,
  type TableValueType,
} from "../adapters/buildTableDraftV2";

interface Props {
  initialDraft?: TableDraft;
  onExistingPreviewChange?: (
    content: ReturnType<typeof buildTableDraftV2>,
  ) => void;
  saveAvailable?: boolean;
  menuId: number;
  disabled?: boolean;
  onSaveDraftChange?: (
    draft: TableDraft | null,
  ) => void;
}

export function BackendTableDraftV2({
  saveAvailable = false,
  initialDraft,
  onExistingPreviewChange,
  menuId,
  disabled = false,
  onSaveDraftChange,
}: Props) {
  const { t } = useTranslation(["Editor"]);
  const { theme } = useUnistyles();

  const { setLiveStructuredDraft } =
    useBackendLiveContent();

  const [draft, setDraft] = useState<TableDraft>(
    () => initialDraft ?? createTableDraftV2(),
  );

  const nextColumn = useRef(
    Math.max(0, ...draft.columns.map(column => column.id)) + 1,
  );

  const nextRow = useRef(
    Math.max(0, ...draft.rows.map(row => row.id)) + 1,
  );

  const content = useMemo(
    () => buildTableDraftV2(draft),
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
        : { kind: "table", content },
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
    t(`backendContent.tableDraft.${key}`);

  const renameColumn = (
    id: number,
    name: string,
  ) => {
    if (disabled) return;

    setDraft(current => ({
      ...current,
      columns: current.columns.map(column =>
        column.id === id
          ? { ...column, name }
          : column,
      ),
    }));
  };

  const changeColumnType = (
    id: number,
    type: TableValueType,
  ) => {
    if (disabled) return;

    setDraft(current => ({
      ...current,
      columns: current.columns.map(column =>
        column.id === id
          ? { ...column, type }
          : column,
      ),
    }));
  };

  const addColumn = () => {
    if (disabled) return;

    const id = nextColumn.current++;

    setDraft(current =>
      current.columns.length >= MAX_TABLE_COLUMNS
        ? current
        : {
            columns: [
              ...current.columns,
              {
                id,
                name: "",
                type: "STRING",
              },
            ],
            rows: current.rows.map(row => ({
              ...row,
              values: [...row.values, ""],
            })),
          },
    );
  };

  const removeColumn = (id: number) => {
    if (disabled) return;

    setDraft(current => {
      if (current.columns.length <= 1) {
        return current;
      }

      const index = current.columns.findIndex(
        column => column.id === id,
      );

      if (index < 0) return current;

      return {
        columns: current.columns.filter(
          column => column.id !== id,
        ),
        rows: current.rows.map(row => ({
          ...row,
          values: row.values.filter(
            (_, i) => i !== index,
          ),
        })),
      };
    });
  };

  const addRow = () => {
    if (disabled) return;

    const id = nextRow.current++;

    setDraft(current =>
      current.rows.length >= MAX_TABLE_ROWS
        ? current
        : {
            ...current,
            rows: [
              ...current.rows,
              {
                id,
                values: current.columns.map(
                  column => defaultTableValue(column.type),
                ),
              },
            ],
          },
    );
  };

  const removeRow = (id: number) => {
    if (disabled) return;

    setDraft(current => ({
      ...current,
      rows: current.rows.filter(row => row.id !== id),
    }));
  };

  const updateCell = (
    rowId: number,
    columnId: number,
    value: string,
  ) => {
    if (disabled) return;

    setDraft(current => {
      const index = current.columns.findIndex(
        column => column.id === columnId,
      );

      if (index < 0) return current;

      return {
        ...current,
        rows: current.rows.map(row =>
          row.id === rowId
            ? {
                ...row,
                values: row.values.map((cell, i) =>
                  i === index ? value : cell,
                ),
              }
            : row,
        ),
      };
    });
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

      {invalid && (
        <ThemedText accessibilityRole="alert">
          {tr("invalidCell")}
        </ThemedText>
      )}
    </View>
  );

  const boxStyle = {
    gap: 8,
    padding: 8,
    borderWidth: 1,
    borderRadius: 6,
    borderColor: theme.colors.border,
  };

  return (
    <View
      testID="backend-table-draft"
      style={{ gap: 12, width: "100%", minWidth: 0 }}
    >
      <ThemedText style={{
        fontSize: 17,
        fontWeight: "600",
      }}>
        {tr("title")}
      </ThemedText>

      <ThemedText>{tr("localHint")}</ThemedText>

      <ThemedText style={{ fontWeight: "600" }}>
        {tr("columns")}
      </ThemedText>

      {draft.columns.map(column => (
        <View key={column.id} style={boxStyle}>
          {field(
            tr("columnName"),
            column.name,
            value => renameColumn(column.id, value),
            `table-column-${column.id}`,
            200,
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
                  flexGrow: 1,
                  flexBasis: 65,
                }}
              >
                <ActionButton
                  label={type}
                  size="xs"
                  variant={
                    column.type === type
                      ? "primary"
                      : "secondary"
                  }
                  disabled={disabled}
                  onPress={() =>
                    changeColumnType(column.id, type)
                  }
                />
              </View>
            ))}
          </View>

          <ActionButton
            label={tr("removeColumn")}
            size="xs"
            disabled={
              disabled || draft.columns.length <= 1
            }
            onPress={() => removeColumn(column.id)}
          />
        </View>
      ))}

      <ActionButton
        label={tr("addColumn")}
        size="sm"
        disabled={
          disabled ||
          draft.columns.length >= MAX_TABLE_COLUMNS
        }
        onPress={addColumn}
      />

      <ThemedText style={{ fontWeight: "600" }}>
        {tr("rows")}
      </ThemedText>

      {draft.rows.map((row, rowIndex) => (
        <View key={row.id} style={boxStyle}>
          <ThemedText style={{ fontWeight: "600" }}>
            {t("backendContent.tableDraft.row", {
              index: rowIndex + 1,
            })}
          </ThemedText>

          <View style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
          }}>
            {draft.columns.map((column, index) => {
              const value = row.values[index] ?? "";

              const invalid =
                normalizeTableDraftValue(
                  value,
                  column.type,
                ) === null;

              return (
                <View
                  key={column.id}
                  style={{
                    flexBasis: 130,
                    flexGrow: 1,
                    minWidth: 0,
                  }}
                >
                  {column.type === "BOOLEAN" ? (
                    <View style={{ gap: 4 }}>
                      <ThemedText>
                        {column.name || tr("columnName")}
                      </ThemedText>

                      <View style={{
                        flexDirection: "row",
                        gap: 4,
                      }}>
                        {["true", "false"].map(boolean => (
                          <View
                            key={boolean}
                            style={{ flex: 1 }}
                          >
                            <ActionButton
                              label={tr(boolean)}
                              size="xs"
                              variant={
                                value.trim().toLowerCase()
                                  === boolean
                                  ? "primary"
                                  : "secondary"
                              }
                              disabled={disabled}
                              onPress={() =>
                                updateCell(
                                  row.id,
                                  column.id,
                                  boolean,
                                )
                              }
                            />
                          </View>
                        ))}
                      </View>

                      {invalid && (
                        <ThemedText
                          accessibilityRole="alert"
                        >
                          {tr("invalidCell")}
                        </ThemedText>
                      )}
                    </View>
                  ) : field(
                    column.name || tr("columnName"),
                    value,
                    next => updateCell(
                      row.id,
                      column.id,
                      next,
                    ),
                    `table-cell-${row.id}-${column.id}`,
                    MAX_TABLE_CELL_LENGTH,
                    invalid,
                  )}
                </View>
              );
            })}
          </View>

          <ActionButton
            label={tr("removeRow")}
            size="xs"
            disabled={disabled}
            onPress={() => removeRow(row.id)}
          />
        </View>
      ))}

      <ActionButton
        label={tr("addRow")}
        size="sm"
        disabled={
          disabled ||
          draft.rows.length >= MAX_TABLE_ROWS
        }
        onPress={addRow}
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