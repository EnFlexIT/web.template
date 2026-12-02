import React, { Dispatch } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useUnistyles } from "react-native-unistyles";

import type {
  SiteContentProperties as SiteContentPropertiesType,
} from "@/api/implementation/Dynamic-Content-Api";

import { ThemedText } from "@/template/components/design-system/themed/ThemedText";

import {
  mapBackendPropertiesV2,
  formatBackendTableCellV2,
  type BackendPropertiesModelV2,
} from "@/template/editor/adapters/mapBackendDisplayContentV2";

export function SiteContentPropertiesView({
  model,
}: {
  model: BackendPropertiesModelV2;
}) {
  const { t, i18n } = useTranslation(["Editor"]);
  const { theme } = useUnistyles();

  const language =
    i18n.resolvedLanguage ?? i18n.language ?? "en";

  const border = theme.colors.border;

  return (
    <View
      testID="backend-display-properties"
      style={{
        width: "100%",
        minWidth: 0,
        borderWidth: 1,
        borderColor: border,
        borderRadius: 10,
        overflow: "hidden",
      }}
    >
      {model.entries.length === 0 && (
        <View style={{ padding: 16 }}>
          <ThemedText>
            {t("backendContent.displayEmptyTable")}
          </ThemedText>
        </View>
      )}

      {model.entries.map((entry, index) => (
        <View
          key={index}
          style={{
            flexDirection: "row",
            alignItems: "center",
            backgroundColor:
              index % 2 === 1
                ? "#8080800A"
                : "transparent",
            borderBottomWidth:
              index < model.entries.length - 1
                ? 1
                : 0,
            borderBottomColor: border,
          }}
        >
          <View
            style={{
              flex: 1,
              minWidth: 0,
              padding: 12,
            }}
          >
            <ThemedText style={{ fontWeight: "600" }}>
              {entry.key}
            </ThemedText>
          </View>

          <View
            style={{
              flex: 1,
              minWidth: 0,
              padding: 12,
              borderLeftWidth: 1,
              borderLeftColor: border,
            }}
          >
            <ThemedText>
              {formatBackendTableCellV2(
                entry.value,
                entry.valueType,
                language,
              )}
            </ThemedText>
          </View>
        </View>
      ))}
    </View>
  );
}

type SiteContentPropertiesProps = {
  content: SiteContentPropertiesType;
  canEdit: boolean;
  setChangerVisible: Dispatch<
    React.SetStateAction<boolean>
  >;
};

export function SiteContentProperties({
  content,
  canEdit,
  setChangerVisible,
}: SiteContentPropertiesProps) {
  const { t } = useTranslation(["Editor"]);
  const model = mapBackendPropertiesV2(content);

  if (model.kind === "invalid") {
    return (
      <ThemedText>
        {t("backendContent.displayInvalid")}
      </ThemedText>
    );
  }

  if (content.editable && canEdit) {
    return (
      <Pressable
        style={{ width: "100%" }}
        onPress={() => setChangerVisible(true)}
      >
        <SiteContentPropertiesView model={model} />
      </Pressable>
    );
  }

  return <SiteContentPropertiesView model={model} />;
}
