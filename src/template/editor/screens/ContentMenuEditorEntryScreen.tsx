import React from "react";
import { useTranslation } from "react-i18next";
import { useRoute, type RouteProp } from "@react-navigation/native";

import { BackendMenuContentScreenV2 } from "./BackendMenuContentScreenV2";
import { useAppSelector } from "@/template/state/store/useAppSelector";
import { selectBackendContentWriteContext } from "../adapters/updateBackendContentElementFromStore";
import { selectCanEditInUiPreview } from "@/template/state/authorization/selectUiPreviewMode";
import { ThemedText } from "@/template/components/design-system/themed/ThemedText";

type EditorRoute = RouteProp<
  {
    "3027": {
      backendMenuId?: number;
    } | undefined;
  },
  "3027"
>;

export function ContentMenuEditorEntryScreen() {
  const { t } = useTranslation(["Editor"]);

  const canOpenBackendEditor = useAppSelector(state => {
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

  const route = useRoute<EditorRoute>();
  const backendMenuId = route.params?.backendMenuId;

  if (backendMenuId === undefined) {
    return (
      <ThemedText>
        {t("editorEntry.selectMenu")}
      </ThemedText>
    );
  }

  if (
    !Number.isSafeInteger(backendMenuId) ||
    backendMenuId <= 0
  ) {
    return (
      <ThemedText>
        {t("editorEntry.invalidMenu")}
      </ThemedText>
    );
  }

  if (!canOpenBackendEditor) {
    return (
      <ThemedText>
        {t("editorEntry.notAuthorized")}
      </ThemedText>
    );
  }

  return (
    <BackendMenuContentScreenV2
      menuId={backendMenuId}
    />
  );
}
