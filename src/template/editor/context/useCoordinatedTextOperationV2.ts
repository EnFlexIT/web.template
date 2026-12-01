import { useLayoutEffect, useRef } from "react";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import {
  selectCanEditInUiPreview,
} from "@/template/state/authorization/selectUiPreviewMode";

import {
  selectBackendContentWriteContext,
} from "../adapters/updateBackendContentElementFromStore";

import {
  useBackendContentOperationV2,
} from "./BackendContentLivePreviewContext";

type TextOperationKind = "update" | "create";

export function useCoordinatedTextOperationV2(
  menuId: number,
  getState: () => TemplateRootState,
) {
  const operations = useBackendContentOperationV2();

  const mounted = useRef(false);
  const currentMenu = useRef(menuId);

  currentMenu.current = menuId;

  useLayoutEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const readContext = () => {
    const state = getState();

    if (!state?.api) return null;

    const context =
      selectBackendContentWriteContext(state);

    if (
      !context ||
      state.backendRoles?.status !== "ready" ||
      !selectCanEditInUiPreview(state) ||
      !context.isLoggedIn ||
      !context.canEdit ||
      context.isLoggingOut ||
      context.isSwitchingServer ||
      !context.server?.trim() ||
      !Number.isSafeInteger(context.authGeneration) ||
      context.authGeneration < 0 ||
      !context.client
    ) {
      return null;
    }

    return { ...context };
  };

  const renderedContext = readContext();

  const isSameContext = () => {
    if (
      !mounted.current ||
      currentMenu.current !== menuId ||
      !renderedContext
    ) {
      return false;
    }

    const current = readContext();

    return (
      current !== null &&
      current.client === renderedContext.client &&
      current.server === renderedContext.server &&
      current.authGeneration ===
        renderedContext.authGeneration
    );
  };

  const start = (kind: TextOperationKind) => {
    if (
      !isSameContext() ||
      operations.isOperationBlocked()
    ) {
      return null;
    }

    const token = operations.beginOperation(
      kind,
      [menuId],
    );

    if (token === null) return null;

    let writeStarted = false;

    const isCurrent = () =>
      isSameContext() &&
      operations.isOperationOwner(token);

    return {
      isCurrent,

      onWriteStarted: () => {
        if (
          !isCurrent() ||
          !operations.markWriteStarted(token)
        ) {
          throw new Error("Content operation is stale");
        }

        writeStarted = true;
      },

      hasStartedWriting: () => writeStarted,

      finish: (verified: boolean) =>
        operations.finishOperation(
          token,
          verified
            ? "verified"
            : writeStarted
              ? "uncertain"
              : "aborted",
        ),
    };
  };

  return {
    phase: operations.phase,
    blocked:
      !renderedContext ||
      !operations.available ||
      operations.phase !== "idle",
    start,
    isMounted: () => mounted.current,
  };
}
