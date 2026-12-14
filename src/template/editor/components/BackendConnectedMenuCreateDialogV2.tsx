import React, { useLayoutEffect, useRef } from "react";
import { useStore } from "react-redux";
import { useTranslation } from "react-i18next";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  useAppSelector,
} from "@/template/state/store/useAppSelector";

import {
  useAppDispatch,
} from "@/template/state/store/useAppDispatch";

import {
  initializeMenu,
} from "@/template/state/navigation/menuSlice";

import {
  selectCanEditInUiPreview,
} from "@/template/state/authorization/selectUiPreviewMode";

import {
  selectAvailableGroupRoles,
} from "@/template/state/authorization/selectGroupMenuRole";

import {
  selectBackendContentWriteContext,
} from "../adapters/updateBackendContentElementFromStore";

import {
  submitBackendMenuCreateV2,
} from "../adapters/submitBackendMenuCreateV2";

import type {
  BackendMenuAccessMode,
} from "../adapters/backendMenuAccessPolicyV2";

import {
  BackendMenuCreateDialogV2,
  type BackendMenuCreateDialogV2Props,
} from "./BackendMenuCreateDialogV2";

type Props = Omit<
  BackendMenuCreateDialogV2Props,
  "onSubmit" | "restrictedOnly"
>;

import type {
  BackendMenuCreateContext,
} from "../adapters/createBackendMenuV2";

function selectBackendMenuCreateContext(
  state: TemplateRootState,
): BackendMenuCreateContext {
  const context = selectBackendContentWriteContext(state);

  return {
    ...context,
    client: state.api.dynamic_content_api_v2.defaultApi,
  };
}

type DialogSnapshot = {
  context: BackendMenuCreateContext;
  language: string;
  parentId: number | null;
};

function canCreateMenu(state: TemplateRootState): boolean {
  const context = selectBackendContentWriteContext(state);

  return (
    typeof context.server === "string" &&
    context.server.trim().length > 0 &&
    Number.isSafeInteger(context.authGeneration) &&
    Boolean(context.client) &&
    state.api.isPointingToServer &&
    state.backendRoles.status === "ready" &&
    state.groupRoles.status === "ready" &&
    selectCanEditInUiPreview(state) &&
    context.isLoggedIn &&
    context.canEdit &&
    !context.isLoggingOut &&
    !context.isSwitchingServer &&
    selectAvailableGroupRoles(state).length > 0
  );
}

export function BackendConnectedMenuCreateDialogV2(
  props: Props,
) {
  const store = useStore<TemplateRootState>();
  const dispatch = useAppDispatch();
  const { i18n } = useTranslation(["Editor"]);

  const enabled = useAppSelector(canCreateMenu);

  const snapshotRef = useRef<DialogSnapshot | null>(null);

  function getLanguage(): string {
    return (i18n.resolvedLanguage || i18n.language || "")
      .split("-")[0]
      .toLowerCase();
  }

  useLayoutEffect(() => {
    if (!props.visible) {
      snapshotRef.current = null;
      return;
    }

    snapshotRef.current = {
      context: {
        ...selectBackendMenuCreateContext(store.getState()),
      },
      language: getLanguage(),
      parentId: props.parentId,
    };

    return () => {
      snapshotRef.current = null;
    };
  }, [props.visible, store]);

  async function submit(
    caption: string,
    allowedRoles: readonly string[],
    accessMode: BackendMenuAccessMode = "restricted",
  ): Promise<void> {
    const snapshot = snapshotRef.current;

    if (!snapshot || snapshot.parentId !== props.parentId) {
      throw new Error("create.sessionChanged");
    }

    if (
      accessMode !== "restricted" ||
      !canCreateMenu(store.getState())
    ) {
      throw new Error("create.permissionDenied");
    }

    await submitBackendMenuCreateV2({
      caption,
      allowedRoles,
      accessMode,
      parentId: snapshot.parentId,
      language: snapshot.language,
      expectedContext: snapshot.context,

      getContext: () =>
        selectBackendMenuCreateContext(store.getState()),

      getAvailableRoles: () =>
        selectAvailableGroupRoles(store.getState()),

      getLanguage,

      isDialogCurrent: () =>
        snapshotRef.current === snapshot,

      // Require current verified permissions for role assignment.
      canAssignRoles: () =>
        canCreateMenu(store.getState()),

      refreshMenus: async () => {
        await dispatch(initializeMenu()).unwrap();
      },
    });
  }

  function close() {
    snapshotRef.current = null;
    props.onClose();
  }

  return (
    <BackendMenuCreateDialogV2
      {...props}
      onClose={close}
      restrictedOnly={enabled}
      onSubmit={enabled ? submit : undefined}
    />
  );
}