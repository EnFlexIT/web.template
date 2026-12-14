import { ThemedText as Text } from "@/template/components/design-system/themed/ThemedText";
import { useUnistyles } from "react-native-unistyles";
import React, {
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  buildBackendMenuPolicyV2,
  canCreateBackendSubmenuV2,
  canMoveBackendMenuToParentV2,
} from "../adapters/backendMenuPolicyV2";
import { BackendConnectedMenuCreateDialogV2 } from "./BackendConnectedMenuCreateDialogV2";
import { useTranslation } from "react-i18next";
import { ActionButton } from "@/template/components/design-system/ui-elements/ActionButton";
import {
  planBackendMenuDeletionV2,
  type BackendMenuDeletionPlan,
} from "../adapters/planBackendMenuDeletionV2";
import {
  Pressable,
  View,
} from "react-native";
import { useStore } from "react-redux";
import {
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from "@react-navigation/native";

import {
  Dropdown,
} from "@/template/components/design-system/ui-elements/Dropdown";

import {
  BaseModal,
} from "@/template/components/design-system/ui-elements/BaseModal";

import {
  TextInput,
} from "@/template/components/design-system/ui-elements/TextInput";

import {
  useAppSelector,
} from "@/template/state/store/useAppSelector";

import {
  useAppDispatch,
} from "@/template/state/store/useAppDispatch";

import {
  initializeMenu,
} from "@/template/state/navigation/menuSlice";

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
  renameBackendMenuV2,
} from "../adapters/renameBackendMenuV2";

import {
  loadBackendMenusForEditorV2,
} from "../adapters/loadBackendMenusForEditorV2";

import {
  validateBackendMenuSiblingPositionsV2,
} from "../adapters/backendMenuPositionValidatorV2";
import {
  reorderBackendMenuV2,
} from "../adapters/reorderBackendMenuV2";

import {
  moveBackendMenuV2,
} from "../adapters/moveBackendMenuV2";

import {
  planBackendMenuMoveV2,
} from "../adapters/planBackendMenuMoveV2";

import {
  planBackendMenuReorderV2,
} from "../adapters/planBackendMenuReorderV2";

import {
  useRef as useMenuReorderRef,
} from "react";

import {
  selectAvailableGroupRoles,
} from "@/template/state/authorization/selectGroupMenuRole";

// P02_CREATE_LOCALIZED_ERRORS

const EMPTY_CREATE_GROUP_ROLES: readonly string[] = [];

// Enable only after the authorized full menu inventory
// and backend structural operations have been verified.


export interface BackendMenuContextActionsV2Props {
  menuId: number;
  canAddSubmenu?: boolean;
}

export function BackendMenuContextActionsV2(
  props: BackendMenuContextActionsV2Props,
) {
  const sessionKey = useAppSelector(state => {
    const context = selectBackendContentWriteContext(state);

    return JSON.stringify([
      props.menuId,
      props.canAddSubmenu === true,
      context.server,
      context.authGeneration,
      context.isLoggedIn,
      context.canEdit,
      context.isLoggingOut,
      context.isSwitchingServer,
      state.backendRoles.status,
      selectCanEditInUiPreview(state),
      state.language.language,
    ]);
  });

  const client = useAppSelector(
    state => state.api?.dynamic_content_api_v2?.defaultApi,
  );

  // A replaced client must invalidate the dialog scope too.
  const clientScope = useRef({
    client,
    version: 0,
  });

  if (clientScope.current.client !== client) {
    clientScope.current = {
      client,
      version: clientScope.current.version + 1,
    };
  }

  const scopeKey = JSON.stringify([
    sessionKey,
    clientScope.current.version,
  ]);

  return (
    <BackendMenuContextActionsScopedV2
      key={scopeKey}
      {...props}
    />
  );
}

function BackendMenuContextActionsScopedV2({
  menuId,
  canAddSubmenu = false,
}: BackendMenuContextActionsV2Props) {
  const { theme } = useUnistyles();

  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const dispatch = useAppDispatch();
  const store = useStore();

  const language = useAppSelector(
    state => state.language.language,
  );

  const allowed = useAppSelector(state => {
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

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deletePlan, setDeletePlan] =
    useState<BackendMenuDeletionPlan | null>(null);

  const [deleteBusy, setDeleteBusy] = useState(false);
  const deleteActionLock = useRef(false);

  const deleteSnapshot = useRef<{
    context: ReturnType<typeof getRenameContext>;
    parentId: number | null;
    caption: string;
  } | null>(null);

  const { t } = useTranslation(["Editor"]);

  const [moveOpen, setMoveOpen] = useState(false);
  const [moveLoading, setMoveLoading] = useState(false);
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveError, setMoveError] = useState("");
  const [moveSnapshot, setMoveSnapshot] = useState<{
    parentId: number | null;
    originalPosition: number;
    sourceMenuId: number;
    targets: Array<{
      menuId: number;
      caption: string;
    }>;
    siblings: Array<{
      menuId: number;
      caption: string;
      position: number;
    }>;
    context: ReturnType<typeof getRenameContext>;
    language: string;
  } | null>(null);

  const [movePosition, setMovePosition] = useState<number>(1);

  const [moveMode, setMoveMode] = useState<
    "reorder" | "parent"
  >("reorder");

  const [moveTargetId, setMoveTargetId] =
    useState<number | null>(null);

  const moveActionLock = useMenuReorderRef(false);

  const createAvailableRoles = useAppSelector(state =>
    state.api && state.groupRoles
      ? selectAvailableGroupRoles(state)
      : EMPTY_CREATE_GROUP_ROLES,
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createParentError, setCreateParentError] = useState("");

  const createRequestVersion = useMenuReorderRef(0);
  const mountedRef = useRef(false);
  const moveRequestVersion = useRef(0);

  useLayoutEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      createRequestVersion.current += 1;
      moveRequestVersion.current += 1;
    };
  }, []);
  const [createParentCaption, setCreateParentCaption] = useState("");

  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTitle, setRenameTitle] = useState("");
  const [renameError, setRenameError] = useState("");
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameLoading, setRenameLoading] = useState(false);

  function getState(): TemplateRootState {
    return store.getState() as TemplateRootState;
  }

  function getRenameContext() {
    const state = getState();
    const context = selectBackendContentWriteContext(state);

    return {
      ...context,
      client: state.api.dynamic_content_api_v2.defaultApi,
    };
  }

  function closeCreateDialog() {
    createRequestVersion.current += 1;

    setCreateOpen(false);
    setCreateLoading(false);
    setCreateParentError("");
    setCreateParentCaption("");
  }

  async function openCreateDialog() {
    if (!mountedRef.current) return;

    const requestVersion = ++createRequestVersion.current;

    const isCurrentRequest = () =>
      mountedRef.current &&
      createRequestVersion.current === requestVersion;

    setCreateOpen(true);
    setCreateLoading(true);
    setCreateParentError("");
    setCreateParentCaption("");

    try {
      const before = { ...getRenameContext() };
      const stateBefore = getState();

      if (
        !canAddSubmenu ||
        stateBefore.backendRoles.status !== "ready" ||
        !selectCanEditInUiPreview(stateBefore) ||
        !before.isLoggedIn ||
        !before.canEdit ||
        before.isLoggingOut ||
        before.isSwitchingServer ||
        !before.server.trim() ||
        !Number.isSafeInteger(before.authGeneration)
      ) {
        throw new Error("create.permissionDenied");
      }

      const items = await loadBackendMenusForEditorV2({
        getState,
      });

      if (!isCurrentRequest()) return;

      const after = getRenameContext();
      const stateAfter = getState();

      if (
        after.client !== before.client ||
        after.server !== before.server ||
        after.authGeneration !== before.authGeneration ||
        stateAfter.language.language !== language ||
        stateAfter.backendRoles.status !== "ready" ||
        !selectCanEditInUiPreview(stateAfter) ||
        !after.isLoggedIn ||
        !after.canEdit ||
        after.isLoggingOut ||
        after.isSwitchingServer
      ) {
        throw new Error("create.sessionChanged");
      }

      // The shared inventory loader has already validated
      // the complete response and backend hierarchy.

      const matches = items.filter(
        item => item.menuId === menuId,
      );

      if (
        matches.length !== 1 ||
        typeof matches[0].caption !== "string" ||
        !matches[0].caption.trim()
      ) {
        throw new Error("create.parentNotFound");
      }

      const policy = buildBackendMenuPolicyV2(items);

      if (!canCreateBackendSubmenuV2(policy, menuId)) {
        throw new Error("create.maxDepthReached");
      }

      try {
        validateBackendMenuSiblingPositionsV2(
          items,
          menuId,
        );
      } catch {
        throw new Error("create.invalidPositions");
      }

      setCreateParentCaption(
        matches[0].pathCaption || matches[0].caption,
      );
    } catch (error) {
      if (!isCurrentRequest()) return;

      setCreateParentCaption("");

      setCreateParentError(
        error instanceof Error &&
        [
          "create.permissionDenied",
          "create.sessionChanged",
          "create.inventoryUnavailable",
          "create.parentNotFound",
          "create.invalidParent",
          "create.maxDepthReached",
          "create.invalidPositions",
        ].includes(error.message)
          ? error.message
          : "create.loadError",
      );
    } finally {
      if (isCurrentRequest()) {
        setCreateLoading(false);
      }
    }
  }

  async function openRenameDialog() {
    setRenameTitle("");
    setRenameError("");
    setRenameOpen(true);
    setRenameLoading(true);

    try {
      const before = { ...getRenameContext() };

      if (
        !before.isLoggedIn ||
        !before.canEdit ||
        before.isLoggingOut ||
        before.isSwitchingServer
      ) {
        throw new Error(t("menuErrors.permissionDenied"));
      }

      const response = await before.client.getMenus(language);

      const after = getRenameContext();

      if (
        after.client !== before.client ||
        after.server !== before.server ||
        after.authGeneration !== before.authGeneration ||
        !after.isLoggedIn ||
        after.isLoggingOut ||
        after.isSwitchingServer
      ) {
        throw new Error(t("menuErrors.sessionChanged"));
      }

      const items = response.data?.menuList;

      if (!Array.isArray(items)) {
        throw new Error(t("menuErrors.menuListUnavailable"));
      }

      const matches = items.filter(item => item.menuId === menuId);

      if (matches.length !== 1) {
        throw new Error(t("menuErrors.menuNotUnique"));
      }

      setRenameTitle(matches[0].caption);
    } catch (error) {
      setRenameError(
        error instanceof Error
          ? error.message
          : t("menuErrors.menuLoadFailed"),
      );
    } finally {
      setRenameLoading(false);
    }
  }

  function deleteText(
    key: string,
    de: string,
    en: string,
  ): string {
    return t(key, {
      defaultValue: String(language)
        .toLowerCase()
        .startsWith("de") ? de : en,
    });
  }

  function requireDeleteSession(
    before: ReturnType<typeof getRenameContext>,
  ) {
    const api =
      getState().api?.dynamic_content_api_v2?.defaultApi;

    if (
      !canWriteMenuStructure() ||
      !isCurrentMoveSession(before) ||
      !api ||
      api !== before.client
    ) {
      throw new Error("Delete session is invalid");
    }

    return api;
  }

  async function readDeleteCandidate(
    before: ReturnType<typeof getRenameContext>,
  ) {
    requireDeleteSession(before);

    const items = await loadBackendMenusForEditorV2({
      getState,
    });

    const api = requireDeleteSession(before);

    const plan = planBackendMenuDeletionV2(items, menuId);
    const selected = items.find(item => item.menuId === menuId);

    if (!selected) {
      throw new Error("Selected menu is missing");
    }

    const parentId = selected.parentId ?? null;

    // Initial release: no recursive deletion.
    if (plan.descendantCount !== 0) {
      return { plan, parentId, empty: false };
    }

    const response = await api.getMenuContent(menuId);

    requireDeleteSession(before);

    const data = response.data;

    const entries = Array.isArray(data)
      ? data
      : data?.contentList;

    if (!Array.isArray(entries)) {
      throw new Error("Content inventory unavailable");
    }

    return {
      plan,
      parentId,
      empty: entries.length === 0,
    };
  }

  async function openDeleteDialog() {
    if (
      !mountedRef.current ||
      deleteActionLock.current
    ) return;

    deleteActionLock.current = true;
    deleteSnapshot.current = null;

    setDeleteOpen(true);
    setDeleteLoading(true);
    setDeleteError("");
    setDeletePlan(null);

    try {
      const before = { ...getRenameContext() };

      const candidate = await readDeleteCandidate(before);

      requireDeleteSession(before);

      setDeletePlan(candidate.plan);

      if (!candidate.empty) {
        setDeleteError(deleteText(
          "delete.nonEmptyBlocked",
          "Nur leere Men\u00fcs ohne Untermen\u00fcs k\u00f6nnen momentan gel\u00f6scht werden.",
          "Only empty menus without submenus can currently be deleted.",
        ));

        return;
      }

      deleteSnapshot.current = {
        context: before,
        parentId: candidate.parentId,
        caption: candidate.plan.caption,
      };
    } catch {
      if (mountedRef.current) {
        setDeleteError(t("delete.loadError"));
      }
    } finally {
      deleteActionLock.current = false;

      if (mountedRef.current) {
        setDeleteLoading(false);
      }
    }
  }

  function closeDeleteDialog() {
    if (deleteActionLock.current) return;

    deleteSnapshot.current = null;
    setDeletePlan(null);
    setDeleteOpen(false);
  }

  async function saveDelete() {
    const snapshot = deleteSnapshot.current;

    if (
      !snapshot ||
      !deleteOpen ||
      !deletePlan ||
      deleteLoading ||
      deleteBusy ||
      deleteActionLock.current ||
      !canWriteMenuStructure() ||
      !mountedRef.current
    ) return;

    deleteActionLock.current = true;
    setDeleteBusy(true);
    setDeleteError("");

    let writeStarted = false;

    try {
      const candidate = await readDeleteCandidate(
        snapshot.context,
      );

      if (
        !candidate.empty ||
        candidate.parentId !== snapshot.parentId ||
        candidate.plan.caption !== snapshot.caption ||
        candidate.plan.menuId !== menuId
      ) {
        throw new Error("Deletion preview has changed");
      }

      const api = requireDeleteSession(snapshot.context);

      // Invalidate confirmation before the actual write.
      deleteSnapshot.current = null;
      writeStarted = true;

      await api.deleteMenu(menuId);

      requireDeleteSession(snapshot.context);

      const remaining = await loadBackendMenusForEditorV2({
        getState,
      });

      requireDeleteSession(snapshot.context);

      if (remaining.some(item => item.menuId === menuId)) {
        throw new Error("Deletion not verified");
      }

      await dispatch(initializeMenu()).unwrap();

      if (mountedRef.current) {
        setDeletePlan(null);
        setDeleteOpen(false);
      }
    } catch {
      deleteSnapshot.current = null;

      // Never retry DELETE automatically.
      if (
        writeStarted &&
        isCurrentMoveSession(snapshot.context) &&
        canWriteMenuStructure()
      ) {
        try {
          await dispatch(initializeMenu()).unwrap();
        } catch {
          // Keep the result marked as unverified.
        }
      }

      if (mountedRef.current) {
        setDeleteError(
          writeStarted
            ? deleteText(
                "delete.saveUnverified",
                "L\u00f6schergebnis nicht sicher best\u00e4tigt. Bitte Men\u00fcbestand pr\u00fcfen.",
                "Deletion result unverified. Please check the menu inventory.",
              )
            : deleteText(
                "delete.previewChanged",
                "L\u00f6schen abgebrochen. Bitte Dialog erneut \u00f6ffnen.",
                "Deletion cancelled. Please reopen the dialog.",
              ),
        );
      }
    } finally {
      deleteActionLock.current = false;

      if (mountedRef.current) {
        setDeleteBusy(false);
      }
    }
  }

  function isCurrentMoveSession(
    before: ReturnType<typeof getRenameContext>,
  ): boolean {
    const current = getRenameContext();
    const state = getState();

    return (
      mountedRef.current &&
      state.backendRoles.status === "ready" &&
      selectCanEditInUiPreview(state) &&
      state.language.language === language &&
      current.server.trim().length > 0 &&
      Number.isSafeInteger(current.authGeneration) &&
      before.client === current.client &&
      before.server === current.server &&
      before.authGeneration === current.authGeneration &&
      current.isLoggedIn &&
      current.canEdit &&
      !current.isLoggingOut &&
      !current.isSwitchingServer
    );
  }

  async function openMoveDialog() {
    if (!mountedRef.current || moveActionLock.current) return;

    const requestVersion = ++moveRequestVersion.current;

    const isCurrentRequest = () =>
      mountedRef.current &&
      moveRequestVersion.current === requestVersion;

    moveActionLock.current = true;

    setMoveError("");
    setMoveSnapshot(null);
    setMovePosition(1);
    setMoveMode("reorder");
    setMoveTargetId(null);
    setMoveOpen(true);
    setMoveLoading(true);

    try {
      const before = { ...getRenameContext() };

      if (!isCurrentMoveSession(before)) {
        throw new Error("menuErrors.permissionDenied");
      }

      const items = await loadBackendMenusForEditorV2({
        getState,
      });

      if (!isCurrentRequest()) return;

      if (!isCurrentMoveSession(before)) {
        throw new Error("menuErrors.sessionChanged");
      }

      const source = items.find(item => item.menuId === menuId);

      if (!source) {
        throw new Error("menuErrors.selectedMenuMissing");
      }



// Validate the current hierarchy and position inventory.
      planBackendMenuReorderV2({
        items,
        menuId,
        targetPosition: source.position,
      });

      const parentId = source.parentId ?? null;

      const siblings = items
        .filter(item => (item.parentId ?? null) === parentId)
        .sort((a, b) => a.position - b.position)
        .map(item => ({
          menuId: item.menuId,
          caption: item.caption,
          position: item.position,
        }));

      const policy = buildBackendMenuPolicyV2(items);

      const candidateIds = items
        .filter(item =>
          canMoveBackendMenuToParentV2(
            policy,
            menuId,
            item.menuId,
          ),
        )
        .map(item => item.menuId);

      const targets = items
        .filter(candidate => {
          if (!candidateIds.includes(candidate.menuId)) {
            return false;
          }

          try {
            planBackendMenuMoveV2({
              items,
              menuId,
              targetParentId: candidate.menuId,
              allowedParentIds: candidateIds,
            });

            return true;
          } catch {
            return false;
          }
        })
        .map(item => ({
          menuId: item.menuId,
          caption: item.pathCaption || item.caption,
        }));

      setMoveSnapshot({
        parentId,
        originalPosition: source.position,
        sourceMenuId: menuId,
        targets,
        siblings,
        context: before,
        language,
      });

      setMovePosition(source.position);
    } catch (error) {
      if (!isCurrentRequest()) return;

      const knownKeys = [
        "menuErrors.permissionDenied",
        "menuErrors.sessionChanged",
        "menuErrors.selectedMenuMissing",
      ];

      const errorKey =
        error instanceof Error &&
        knownKeys.includes(error.message)
          ? error.message
          : "menuErrors.moveTargetsUnavailable";

      setMoveError(errorKey);
    } finally {
      if (isCurrentRequest()) {
        setMoveLoading(false);
        moveActionLock.current = false;
      }
    }
  }

  async function saveMove() {
    if (
      !canWriteMenuStructure() ||
      !mountedRef.current
    ) return;

    if (
      moveActionLock.current ||
      moveBusy ||
      moveLoading ||
      !moveSnapshot ||
      moveSnapshot.sourceMenuId !== menuId ||
      (
        moveMode === "reorder"
          ? movePosition === moveSnapshot.originalPosition
          : !moveSnapshot.targets.some(
              target => target.menuId === moveTargetId,
            )
      )
    ) return;

    moveActionLock.current = true;

    setMoveBusy(true);
    setMoveError("");

    try {
      if (
        !isCurrentMoveSession(moveSnapshot.context) ||
        moveSnapshot.language !== language
      ) {
        throw new Error("menuErrors.sessionChanged");
      }

      if (moveMode === "parent") {
        if (
          moveTargetId === null ||
          !moveSnapshot.targets.some(
            target => target.menuId === moveTargetId,
          )
        ) {
          throw new Error("menuErrors.movePolicyDenied");
        }

        await moveBackendMenuV2({
          menuId,
          targetParentId: moveTargetId,
          expectedParentId: moveSnapshot.parentId,
          allowedParentIds: moveSnapshot.targets.map(
            target => target.menuId,
          ),
          language,
          getContext: () => {
            const current = getRenameContext();

            return {
              ...current,
              canEdit:
                current.canEdit &&
                isCurrentMoveSession(moveSnapshot.context) &&
                moveSnapshot.language === language,
            };
          },
        });
      } else {
        await reorderBackendMenuV2({
          menuId,
          targetPosition: movePosition,
          expectedParentId: moveSnapshot.parentId,
          expectedSiblingIds: moveSnapshot.siblings.map(
            item => item.menuId,
          ),
          language,
          getContext: () => {
            const current = getRenameContext();

            return {
              ...current,
              canEdit:
                current.canEdit &&
                isCurrentMoveSession(moveSnapshot.context) &&
                moveSnapshot.language === language,
            };
          },
        });
      }

      if (!isCurrentMoveSession(moveSnapshot.context)) {
        throw new Error("menuErrors.sessionChanged");
      }

      setMoveSnapshot(null);

      await dispatch(initializeMenu()).unwrap();

      setMoveOpen(false);
    } catch (error) {
      // Prevent retrying a potentially already committed update.
      setMoveSnapshot(null);

      const knownKeys = [
        "menuErrors.sessionChanged",
        "menuErrors.movePolicyDenied",
      ];

      let message =
        error instanceof Error &&
        knownKeys.includes(error.message)
          ? error.message
          : "menuActions.moveSaveUnverified";

      // Reload only while the original session is still valid.
      if (
        isCurrentMoveSession(moveSnapshot.context) &&
        moveSnapshot.language === language
      ) {
        try {
          await dispatch(initializeMenu()).unwrap();
        } catch {
          message = "menuActions.moveSaveReloadFailed";
        }
      }

      if (mountedRef.current) {
        setMoveError(message);
      }
    } finally {
      setMoveBusy(false);
      moveActionLock.current = false;
    }
  }

  const movePreview = (() => {
    if (!moveSnapshot) return [];

    const selected = moveSnapshot.siblings.find(
      item => item.menuId === menuId,
    );

    if (!selected) return [];

    const ordered = moveSnapshot.siblings.filter(
      item => item.menuId !== menuId,
    );

    ordered.splice(movePosition - 1, 0, selected);

    return ordered;
  })();

  function canWriteMenuStructure(): boolean {
    const state = getState();
    const context = selectBackendContentWriteContext(state);

    return (
      typeof context.server === "string" &&
    context.server.trim().length > 0 &&
    Number.isSafeInteger(context.authGeneration) &&
    Boolean(context.client) &&
      state.backendRoles.status === "ready" &&
      selectCanEditInUiPreview(state) &&
      context.isLoggedIn &&
      context.canEdit &&
      !context.isLoggingOut &&
      !context.isSwitchingServer &&
      state.api.isPointingToServer
    );
  }

  const moveDisabled =
    !canWriteMenuStructure() ||
    moveBusy ||
    moveLoading ||
    !moveSnapshot ||
    moveSnapshot.sourceMenuId !== menuId ||
    (
      moveMode === "reorder"
        ? movePosition === moveSnapshot.originalPosition
        : !moveSnapshot.targets.some(
            target => target.menuId === moveTargetId,
          )
    );



  async function saveRename() {
    if (renameBusy || renameLoading) return;

    setRenameBusy(true);
    setRenameError("");

    try {
      await renameBackendMenuV2({
        menuId,
        caption: renameTitle,
        language,
        getContext: getRenameContext,
      });

      await dispatch(initializeMenu()).unwrap();

      setRenameOpen(false);
    } catch (error) {
      setRenameError(
        error instanceof Error
          ? error.message
          : t("menuErrors.renameFailed"),
      );
    } finally {
      setRenameBusy(false);
    }
  }

  if (!allowed || !Number.isSafeInteger(menuId) || menuId <= 0) {
    return null;
  }

  return (
    <>
      <Dropdown<string>
        disabledOptions={canAddSubmenu ? [] : ["create"]}
        value="open"
        options={{
          open: t("menuActions.open"),
          rename: t("menuActions.rename"),
          move: t("menuActions.move"),
          create: t("create.action"),
          delete: t("delete.action"),
        }}
        optionIcons={{
          open: "edit-2",
          rename: "edit-2",
          move: "folder",
          create: "folder-plus",
          delete: "trash-2",
        }}
        triggerLabel="⋯"
        minimalMenu
        menuPlacement="auto"
        triggerWidth={32}
        hideChevron
        appearance="menu"
        menuWidth={220}
        size="sm"
        onChange={action => {
          if (action === "open") {
            navigation.navigate("3027", {
              backendMenuId: menuId,
            });
          }

          if (action === "rename") {
            void openRenameDialog();
          }

          if (action === "move") {
            void openMoveDialog();
          }

          if (action === "create" && canAddSubmenu) {
            void openCreateDialog();
          }

          if (action === "delete") {
            void openDeleteDialog();
          }
        }}
      />

      <BackendConnectedMenuCreateDialogV2
        visible={createOpen}
        parentId={menuId}
        parentCaption={createParentCaption}
        loading={createLoading}
        parentError={createParentError ? t(createParentError) : ""}
        availableRoles={createAvailableRoles}
        onClose={closeCreateDialog}
      />
      <BaseModal
        visible={deleteOpen}
        onClose={closeDeleteDialog}
        width={520}
      >
        <View style={{ gap: 16 }}>
          <Text style={{ fontSize: 19, fontWeight: "600" }}>
            {t("delete.title")}
          </Text>

          {deleteLoading && (
            <Text>{t("delete.loading")}</Text>
          )}

          {deleteError !== "" && (
            <Text accessibilityRole="alert">
              {deleteError}
            </Text>
          )}

          {!deleteLoading && deletePlan !== null && (
            <>
              <Text>
                {t("delete.warning", {
                  name: deletePlan.caption,
                })}
              </Text>

              <Text>
                {t("delete.visibleSubmenus", {
                  count: deletePlan.descendantCount,
                })}
              </Text>

              <Text>
                {deleteText(
                  "delete.permanentWarning",
                  "Das Men\u00fc wird endg\u00fcltig gel\u00f6scht.",
                  "The menu will be permanently deleted.",
                )}
              </Text>
            </>
          )}

          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              gap: 12,
            }}
          >
            <ActionButton
              label={t("delete.cancel")}
              variant="secondary"
              disabled={deleteLoading || deleteBusy}
              onPress={closeDeleteDialog}
            />

            <ActionButton
              label={
                deleteBusy
                  ? deleteText(
                      "delete.saving",
                      "Wird gel\u00f6scht...",
                      "Deleting...",
                    )
                  : t("delete.confirm", {
                      count: deletePlan?.totalCount ?? 0,
                    })
              }
              disabled={
                !canWriteMenuStructure() ||
                deleteLoading ||
                deleteBusy ||
                deleteError !== "" ||
                deletePlan === null ||
                deleteSnapshot.current === null
              }
              onPress={() => void saveDelete()}
            />
          </View>
        </View>
      </BaseModal>

      <BaseModal
        visible={moveOpen}
        onClose={() => {
          if (!moveActionLock.current) setMoveOpen(false);
        }}
        width={520}
      >
        <View style={{ gap: 16 }}>
          <Text style={{ fontSize: 19, fontWeight: "600" }}>
            {t("menuActions.moveTitle")}
          </Text>

          {moveSnapshot && (
            <View style={{
              flexDirection: "row",
              gap: 8,
            }}>
              {(["reorder", "parent"] as const).map(mode => (
                <Pressable
                  key={mode}
                  disabled={moveBusy || moveLoading}
                  onPress={() => setMoveMode(mode)}
                  style={{
                    flex: 1,
                    padding: 12,
                    borderWidth: 1,
                    borderRadius: 6,
                    borderColor: moveMode === mode
                      ? theme.colors.primary
                      : theme.colors.border,
                    backgroundColor: moveMode === mode
                      ? theme.colors.background
                      : "transparent",
                  }}
                >
                  <Text style={{ textAlign: "center" }}>
                    {mode === "reorder"
                      ? t("menuActions.reorderMode")
                      : t("menuActions.moveToMenu")}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          {moveMode === "reorder" && (
          <Text>
            {t("menuActions.reorderDescription")}
          </Text>
          )}

          {moveLoading && (
            <Text>{t("menuActions.moveLoading")}</Text>
          )}

          {moveSnapshot && moveMode === "reorder" && (
            <>
              <Text>
                {t("menuActions.position")}
                {": "}
                {movePosition} / {moveSnapshot.siblings.length}
              </Text>

              {movePreview.map((item, index) => (
                <View
                  key={item.menuId}
                  style={{
                    padding: 12,
                    borderWidth: 1,
                    borderColor: item.menuId === menuId
                      ? theme.colors.primary
                      : theme.colors.border,
                    backgroundColor: item.menuId === menuId
                      ? theme.colors.background
                      : "transparent",
                    borderRadius: 6,
                  }}
                >
                  <Text style={{
                    fontWeight: item.menuId === menuId
                      ? "600"
                      : "400",
                  }}>
                    {index + 1}. {item.caption}
                    {item.menuId === menuId ? " \u2713" : ""}
                  </Text>
                </View>
              ))}

              <View style={{
                flexDirection: "row",
                gap: 12,
              }}>
                <Pressable
                  disabled={moveBusy || movePosition <= 1}
                  onPress={() => setMovePosition(
                    value => Math.max(1, value - 1),
                  )}
                  style={{
                    flex: 1,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    borderRadius: 6,
                    opacity:
                      moveBusy || movePosition <= 1 ? 0.4 : 1,
                  }}
                >
                  <Text style={{ textAlign: "center" }}>
                    {t("menuActions.moveUp")}
                  </Text>
                </Pressable>

                <Pressable
                    testID="backend-menu-move-down"
                    disabled={
                      moveBusy ||
                      movePosition >= moveSnapshot.siblings.length
                    }
                  onPress={() => setMovePosition(
                    value => Math.min(
                      moveSnapshot.siblings.length,
                      value + 1,
                    ),
                  )}
                  style={{
                    flex: 1,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: theme.colors.border,
                    borderRadius: 6,
                    opacity:
                      moveBusy ||
                      movePosition >= moveSnapshot.siblings.length
                        ? 0.4 : 1,
                  }}
                >
                  <Text style={{ textAlign: "center" }}>
                    {t("menuActions.moveDown")}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                disabled={moveBusy}
                onPress={() => setMovePosition(
                  moveSnapshot.originalPosition,
                )}
              >
                <Text>
                  {t("menuActions.resetOrder")}
                </Text>
              </Pressable>
            </>
          )}

          {moveSnapshot && moveMode === "parent" && (
            <View style={{ gap: 10 }}>
              <Text>{t("menuActions.moveParent")}</Text>

              {moveSnapshot.targets.length === 0 && (
                <Text>{t("menuActions.moveEmpty")}</Text>
              )}

              {moveSnapshot.targets.map(target => (
                <Pressable
                  key={target.menuId}
                  disabled={moveBusy || moveLoading}
                  onPress={() => setMoveTargetId(target.menuId)}
                  style={{
                    padding: 12,
                    borderWidth: 1,
                    borderRadius: 6,
                    borderColor:
                      moveTargetId === target.menuId
                        ? theme.colors.primary
                        : theme.colors.border,
                    backgroundColor:
                      moveTargetId === target.menuId
                        ? theme.colors.background
                        : "transparent",
                  }}
                >
                  <Text>
                    {moveTargetId === target.menuId
                      ? "\u2713 "
                      : ""}
                    {target.caption}
                  </Text>
                </Pressable>
              ))}

              {moveTargetId !== null && (
                <Text>
                {t("menuActions.appendToTarget")}
                </Text>
              )}
            </View>
          )}

          {!canWriteMenuStructure() && (
            <Text>
              {t("menuErrors.fullInventoryRequired")}
            </Text>
          )}

          {moveError !== "" && (
            <Text style={{ color: theme.colors.notification }}>
              {t(moveError, { defaultValue: moveError })}
            </Text>
          )}

          <View style={{
            flexDirection: "row",
            justifyContent: "flex-end",
            gap: 12,
          }}>
            <Pressable
              disabled={moveBusy || moveLoading}
              onPress={() => setMoveOpen(false)}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text>{t("menuActions.cancel")}</Text>
            </Pressable>

            <Pressable
                testID="backend-menu-move-save"
                accessibilityRole="button"
                accessibilityState={{ disabled: moveDisabled }}
                disabled={moveDisabled}
                onPress={() => void saveMove()}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
                backgroundColor: "#2463eb",
                borderRadius: 6,
                opacity: moveDisabled ? 0.4 : 1,
              }}
            >
              <Text style={{ color: "#ffffff" }}>
                {moveBusy
                  ? t("menuActions.savingOrder")
                  : moveMode === "parent"
                    ? t("menuActions.move")
                    : t("menuActions.saveOrder")}
              </Text>
            </Pressable>
          </View>
        </View>
      </BaseModal>
      <BaseModal
        visible={renameOpen}
        onClose={() => {
          if (!renameBusy) setRenameOpen(false);
        }}
        width={520}
      >
        <View style={{ gap: 16 }}>
          <Text style={{ fontSize: 19, fontWeight: "600" }}>
            {t("menuActions.renameTitle")}
          </Text>

          <TextInput
            label={t("menuActions.renameLabel")}
            value={renameTitle}
            onChangeText={setRenameTitle}
            placeholder={t("menuActions.renamePlaceholder")}
          />

          {renameLoading && (
            <Text>{t("menuActions.renameLoading")}</Text>
          )}

          {renameError !== "" && (
            <Text style={{ color: theme.colors.notification }}>
              {renameError}
            </Text>
          )}

          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              gap: 12,
            }}
          >
            <Pressable
              onPress={() => setRenameOpen(false)}
              disabled={renameBusy}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text>{t("menuActions.cancel")}</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                void saveRename();
              }}
              disabled={
                renameBusy ||
                renameLoading ||
                !renameTitle.trim() ||
                renameError !== ""
              }
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
                backgroundColor: "#2463eb",
                opacity:
                  renameBusy ||
                  renameLoading ||
                  !renameTitle.trim()
                    ? 0.5
                    : 1,
              }}
            >
              <Text style={{ color: "#ffffff" }}>
                {renameBusy ? t("menuErrors.saving") : t("menuErrors.save")}
              </Text>
            </Pressable>
          </View>
        </View>
      </BaseModal>
    </>
  );
}