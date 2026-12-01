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
import { BackendMenuCreateDialogV2 } from "./BackendMenuCreateDialogV2";
import { useTranslation } from "react-i18next";
import {
  planBackendMenuDeletionV2,
  type BackendMenuDeletionPlan,
} from "../adapters/planBackendMenuDeletionV2";
import {
  Pressable,
  Text,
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
const STRUCTURAL_MENU_WRITES_ENABLED: boolean = false;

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

  async function openDeleteDialog() {
    setDeleteOpen(true);
    setDeleteLoading(true);
    setDeleteError("");
    setDeletePlan(null);

    try {
      const before = { ...getRenameContext() };

      if (
        !before.isLoggedIn ||
        !before.canEdit ||
        before.isLoggingOut ||
        before.isSwitchingServer
      ) {
        throw new Error("Editing is not permitted");
      }

      const response = await before.client.getMenus(language);

      const after = getRenameContext();

      if (
        after.client !== before.client ||
        after.server !== before.server ||
        after.authGeneration !== before.authGeneration ||
        !after.isLoggedIn ||
        !after.canEdit ||
        after.isLoggingOut ||
        after.isSwitchingServer
      ) {
        throw new Error("Session changed");
      }

      const items = response.data?.menuList;

      if (!Array.isArray(items)) {
        throw new Error("Menu list unavailable");
      }

      const menus = items.map(item => {
        if (
          typeof item.menuId !== "number" ||
          typeof item.caption !== "string"
        ) {
          throw new Error("Invalid menu data");
        }

        return {
          menuId: item.menuId,
          parentId: item.parentId,
          caption: item.caption,
        };
      });

      const plan = planBackendMenuDeletionV2(menus, menuId);

      setDeletePlan(plan);
    } catch {
      setDeleteError("delete.loadError");
    } finally {
      setDeleteLoading(false);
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
      !STRUCTURAL_MENU_WRITES_ENABLED ||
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

  const moveDisabled =
    !STRUCTURAL_MENU_WRITES_ENABLED ||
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

      <BackendMenuCreateDialogV2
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
        onClose={() => setDeleteOpen(false)}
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
            <Text style={{ color: "#b42318" }}>
              {t(deleteError)}
            </Text>
          )}

          <Text
            testID="backend-delete-inventory-warning"
            style={{ color: "#b42318" }}
          >
            {t("delete.inventoryIncomplete")}
          </Text>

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

              <Text style={{ color: "#b42318" }}>
                {t("delete.contentWarning")}
              </Text>

              <Text>{t("delete.disabled")}</Text>
            </>
          )}

          <View
            style={{
              flexDirection: "row",
              justifyContent: "flex-end",
              gap: 12,
            }}
          >
            <Pressable
              onPress={() => setDeleteOpen(false)}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text>{t("delete.cancel")}</Text>
            </Pressable>

            <Pressable
              disabled
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
                backgroundColor: "#b42318",
                opacity: 0.4,
              }}
            >
              <Text style={{ color: "#ffffff" }}>
                {t("delete.confirm", {
                  count: deletePlan?.totalCount ?? 0,
                })}
              </Text>
            </Pressable>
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
                      ? "#2463eb"
                      : "#cccccc",
                    backgroundColor: moveMode === mode
                      ? "#2463eb18"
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
                      ? "#2463eb"
                      : "#cccccc",
                    backgroundColor: item.menuId === menuId
                      ? "#2463eb18"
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
                    borderColor: "#cccccc",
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
                    borderColor: "#cccccc",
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
                        ? "#2463eb"
                        : "#cccccc",
                    backgroundColor:
                      moveTargetId === target.menuId
                        ? "#2463eb18"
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

          {!STRUCTURAL_MENU_WRITES_ENABLED && (
            <Text>
              {t("menuErrors.fullInventoryRequired")}
            </Text>
          )}

          {moveError !== "" && (
            <Text style={{ color: "#b42318" }}>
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
            <Text style={{ color: "#b42318" }}>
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