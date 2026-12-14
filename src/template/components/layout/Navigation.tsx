import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  Pressable,
  ScrollView,
  View,
} from "react-native";

import {
  StyleSheet,
  useUnistyles,
} from "react-native-unistyles";

import {
  useLinkTo,
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from "@react-navigation/native";

import {
  useTranslation,
} from "react-i18next";

import {
  useApplicationConfig,
} from "@/template/application/ApplicationConfigContext";

import {
  ToolBox,
} from "./ToolBox";

import {
  Logo,
} from "./Logo";

import {
  Text,
} from "@/template/components/design-system/stylistic/Text";

import {
  Icon,
} from "@/template/components/design-system/ui-elements/Icon/Icon";

import {
  selectAuthenticationMethod,
  selectApi,
} from "@/template/state/api/apiSlice";

import { selectUiPreviewRoles as selectEffectiveRoles } from "@/template/state/authorization/selectUiPreviewMode";

import {
  getNavigationRuntime,
} from "@/template/navigation/navigationRuntime";

import {
  filterVisibleMenuRoots,
  getHeaderMenuPresentation,
} from "@/template/navigation/filterVisibleMenuRoots";

import {
  useAppDispatch,
} from "@/template/state/store/useAppDispatch";

import {
  useAppSelector,
} from "@/template/state/store/useAppSelector";

import {
  getIdPath,
  isDynamicMenuItem,
  type MenuTree,
  selectMenu,
  setActiveMenuId,
} from "@/template/state/navigation/menuSlice";

import {
  buildMenuPaths,
} from "@/template/navigation/routing/menuPaths";

import {
  getLocalPreviewChildren,
} from "@/template/editor/utils/getLocalPreviewChildren";

import {
  LocalContentSidebarTree,
} from "@/template/editor/components/LocalContentSidebarTree";

import {
  BackendMenuContextActionsV2,
} from "@/template/editor/components/BackendMenuContextActionsV2";

import {
  BackendRootMenuCreateActionV2,
} from "@/template/editor/components/BackendRootMenuCreateActionV2";

import type {
  LocalContentPreviewNode,
} from "@/template/editor/adapters/buildLocalContentPreview";

import {
  useSharedLocalContentPreview,
} from "@/template/editor/context/LocalContentPreviewContext";

import { selectCanEditInUiPreview } from "@/template/state/authorization/selectUiPreviewMode";
import { Dropdown } from "@/template/components/design-system/ui-elements/Dropdown";
import { filterVisibleLocalContent } from "@/template/editor/utils/filterVisibleLocalContent";

interface DrawerItemProps {
  node: MenuTree;

  expanded:
    Record<number, boolean>;

  setExpanded:
    React.Dispatch<
      React.SetStateAction<
        Record<number, boolean>
      >
    >;

  pathById:
    Record<number, string>;

  showIcons:
    boolean;
  localPreviewRoots: readonly LocalContentPreviewNode[];
  onLocalPagePress: (pageId: string) => void;
  onLocalCreate?: (mode: "folder" | "page", parentId: string) => void;
  onLocalManage?: (entryId: string) => void;
}

function DrawerItem({
  node,
  expanded,
  setExpanded,
  pathById,
  showIcons,
  localPreviewRoots,
  onLocalPagePress,
  onLocalCreate,
  onLocalManage,
}: DrawerItemProps) {
  const linkTo =
    useLinkTo();

  const dispatch =
    useAppDispatch();

  const {
    theme,
  } = useUnistyles();

  const { t } =
    useTranslation([
      "Drawer",
    ]);

  const {
    rawMenu,
    activeMenuId,
  } = useAppSelector(
    selectMenu,
  );

  const authenticationMethod =
    useAppSelector(
      selectAuthenticationMethod,
    );

  const effectiveRoles =
    useAppSelector(
      selectEffectiveRoles,
    );
  const canUseContentEditor =
    useAppSelector(selectCanEditInUiPreview);

  const [
    hovered,
    setHovered,
  ] = useState(false);


  const id =
    node.val.menuID;

  const localChildren =
    getNavigationRuntime().menu.items.some(
      item => item.menuID === id,
    )
      ? getLocalPreviewChildren(localPreviewRoots, id)
      : [];

  const isFolder =
    node.children.length > 0 ||
    localChildren.length > 0;

  const isOpen =
    expanded[id] ?? false;

  const path =
    pathById[id] ??
    `/${id}`;

  const {
    menu: menuConfiguration,
  } = getNavigationRuntime();

  const isEnabled =
    menuConfiguration.isEnabled(
      id,
      {
        authenticationMethod,
        effectiveRoles,
      },
    );

  styles.useVariants({
    isCurrentRoute:
      activeMenuId === id,

    hovered,
  });

  const toggle = () => {
    setExpanded(
      (previous) => ({
        ...previous,

        [id]:
          !(
            previous[id] ??
            true
          ),
      }),
    );
  };

  useEffect(() => {
    if (!activeMenuId) {
      return;
    }

    const pathIds =
      getIdPath(
        rawMenu,
        activeMenuId,
      ) ?? [];

    setExpanded(
      (previous) => {
        const next = {
          ...previous,
        };

        for (
          const pathId of
          pathIds
        ) {
          next[pathId] =
            true;
        }

        return next;
      },
    );
  }, [
    activeMenuId,
    rawMenu,
    setExpanded,
  ]);

  if (!isEnabled) {
    return null;
  }

  const isActive =
    activeMenuId === id;

  const iconColor =
    isActive
      ? theme.colors.primary
      : hovered
        ? theme.colors.highlight
        : theme.colors.text;

  const chevronColor =
    hovered
      ? theme.colors.primary
      : theme.colors.text;

  return (
    <View
      style={
        styles.innerContainer
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1, minWidth: 0 }}>
      <Pressable
        onPress={() => {
          dispatch(
            setActiveMenuId(
              id,
            ),
          );

          linkTo(path);

          if (isFolder) {
            toggle();
          }
        }}
        onHoverIn={() =>
          setHovered(true)
        }
        onHoverOut={() =>
          setHovered(false)
        }
        style={[styles.row, styles.menuRow]}
      >
        {isActive && (
          <View
            pointerEvents="none"
            style={styles.activeMenuBackground}
          />
        )}
        <View
          style={
            styles.chevronSlot
          }
        >
          {isFolder ? (
            <Icon
              name={
                isOpen
                  ? "down"
                  : "right"
              }
              size={12}
              color={
                chevronColor
              }
            />
          ) : null}
        </View>

        {showIcons && (
          <View
            style={
              styles.iconSlot
            }
          >
            {node.val.icon ? (
              <Icon
                name={
                  node.val.icon
                }
                size={16}
                color={
                  iconColor
                }
              />
            ) : null}
          </View>
        )}

        <Text
          style={[
            styles.currentlyActiveMenuID,
            styles.highlight,
            styles.noSelect,
          ]}
        >
          {isDynamicMenuItem(
            node.val,
          )
            ? node.val.caption
            : t(
                node.val
                  .caption,
              )}
        </Text>
      </Pressable>
        </View>
        {isDynamicMenuItem(node.val) && (
          <BackendMenuContextActionsV2
            menuId={id}
            canAddSubmenu={true}
          />
        )}
      </View>

      {isFolder &&
        isOpen && (
          <View
            style={[
              styles.childrenContainer,
              styles.innerContainer,
            ]}
          >
            {node.children.map(
              (
                child,
                index,
              ) => (
                <DrawerItem
                  key={
                    child.val
                      .menuID ??
                    index
                  }
                  node={
                    child
                  }
                  expanded={
                    expanded
                  }
                  setExpanded={
                    setExpanded
                  }
                  pathById={
                    pathById
                  }
                  showIcons={
                    showIcons
                  }
                  localPreviewRoots={localPreviewRoots}
                  onLocalPagePress={onLocalPagePress}
                  onLocalCreate={onLocalCreate}
                  onLocalManage={onLocalManage}
                />
              ),
            )}
            {localChildren.length > 0 && (
              <LocalContentSidebarTree
                roots={localChildren}
                onPagePress={onLocalPagePress}
                onCreate={
                  canUseContentEditor
                    ? onLocalCreate
                    : undefined
                }
                onManage={
                  canUseContentEditor
                    ? onLocalManage
                    : undefined
                }
              />
            )}
          </View>
        )}
    </View>
  );
}

interface NavigationProps {

  isWide: boolean;
  isLoggedIn: boolean;
  menu: MenuTree;
  rootMenus?: MenuTree[];
}

export function Navigation({
  menu,
  rootMenus,
  isLoggedIn,
  isWide,

}: NavigationProps) {
  const localPreview =
    useSharedLocalContentPreview();



  const localNavigation =
    useNavigation<NavigationProp<ParamListBase>>();





  const onLocalPagePress = (pageId: string) => {
    localNavigation.navigate("LocalContentPreview", { pageId });
  };

  const availableRootMenus =
    rootMenus ?? [menu];
  const api =
    useAppSelector(
      selectApi,
    );

  const isBaseMode =
    api.isBaseMode === true;

  const {
    rawMenu,
    activeMenuId,
  } = useAppSelector(
    selectMenu,
  );

  const authenticationMethod =
    useAppSelector(selectAuthenticationMethod);

  const effectiveRoles =
    useAppSelector(selectEffectiveRoles);
  const canUseContentEditor =
    useAppSelector(selectCanEditInUiPreview);

  const localPreviewRoots =
    filterVisibleLocalContent(localPreview.roots);

  const visibleRootMenus =
    filterVisibleMenuRoots(
      availableRootMenus,
      id =>
        getNavigationRuntime().menu.isEnabled(
          id,
          {
            authenticationMethod,
            effectiveRoles,
          },
        ),
    );


  const {
    pathById,
  } = useMemo(
    () =>
      buildMenuPaths(
        rawMenu,
      ),
    [
      rawMenu,
    ],
  );

  const [
    expanded,
    setExpanded,
  ] = useState<
    Record<number, boolean>
  >({});

  const {
    displayName,
    navigation,
  } = useApplicationConfig();

  const showIcons =
    navigation.menu.showIcons ===
    true;

  // Presentation only: preserve the original menu tree,
  // routes, permissions and relative backend menu order.
  const isSettingsRoot = (root: MenuTree) =>
    !isDynamicMenuItem(root.val) &&
    root.val.caption === "settings";

  const { sidebarRoots } =
    getHeaderMenuPresentation(
      visibleRootMenus,
      activeMenuId,
    );

  const primaryRootMenus =
    sidebarRoots.filter(root => !isSettingsRoot(root));

  const settingsRootMenus =
    sidebarRoots.filter(isSettingsRoot);

  const renderRootMenu = (root: MenuTree) => (
    <DrawerItem
      key={root.val.menuID}
      node={root}
      expanded={expanded}
      setExpanded={setExpanded}
      pathById={pathById}
      showIcons={showIcons}
      localPreviewRoots={localPreviewRoots}
      onLocalPagePress={onLocalPagePress}
      onLocalCreate={undefined}
      onLocalManage={undefined}
    />
  );


  return (
    <View
      style={{
        flex: 1,
      }}
    >
      <View
        style={{
          flex: 1,
        }}
      >
        <View
          style={[
            styles.logoContainer,
            isWide && { minHeight: 92 },
          ]}
        >
          <Logo
            style={{
              width: 28,
              height: 28,
            }}
          />

          <Text
            style={{
              fontWeight:
                "bold",
            }}
          >
            {displayName}
          </Text>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          <View style={styles.primaryMenuSection}>
            <View
              style={[
                styles.innerContainer,
                styles.menuContainer,
              ]}
            >
              {primaryRootMenus.map(renderRootMenu)}
            </View>
          </View>

          {settingsRootMenus.length > 0 && (
            <View
              style={[
                styles.innerContainer,
                styles.settingsMenuSection,
              ]}
            >
              {settingsRootMenus.map(renderRootMenu)}
            </View>
          )}
        </ScrollView>
      </View>

      <BackendRootMenuCreateActionV2 />

      {!isWide && (
        <View
          style={
            styles.toolboxContainer
          }
        >
          <ToolBox
            isLoggedIn={
              isLoggedIn
            }
            isBaseMode={
              isBaseMode
            }
            compact
          />
        </View>
      )}
    </View>
  );
}

const styles =
  StyleSheet.create(
    (theme) => ({
      innerContainer: {
        gap: 6,
      },

      childrenContainer: {
        marginLeft: 10,
      },

      row: {
        flexDirection:
          "row",

        alignItems:
          "center",

        gap: 6,
      },

      menuRow: {
        minHeight: 28,
        paddingVertical: 4,
        paddingHorizontal: 4,
        borderRadius: 4,
        position: "relative",
      },

      activeMenuBackground: {
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        borderRadius: 4,
        backgroundColor: theme.colors.primary,
        opacity: 0.10,
      },

      chevronSlot: {
        width: 16,
        height: 18,

        alignItems:
          "center",

        justifyContent:
          "center",
      },

      iconSlot: {
        width: 18,
        height: 18,

        alignItems:
          "center",

        justifyContent:
          "center",
      },

      currentlyActiveMenuID: {
        variants: {
          isCurrentRoute: {
            true: {
              fontWeight: "600",
              color: theme.colors.primary,
            },
          },
        },
      },

      highlight: {
        variants: {
          hovered: {
            true: {
              color:
                theme.colors
                  .highlight,
            },
          },
        },
      },

      noSelect: {
        userSelect:
          "none",
      },

      logoContainer: {
        flexDirection:
          "row",

        alignItems:
          "center",

        gap: 7,

        borderBottomColor:
          theme.colors.border,

        borderBottomWidth: 1,

        minHeight: 74,

        padding: 10,
      },

      menuContainer: {
        marginTop: 13,
        padding: 10,
      },

      primaryMenuSection: {
        flexGrow: 0,
        flexShrink: 0,
      },

      settingsMenuSection: {
        paddingHorizontal: 10,
        paddingBottom: 10,
        paddingTop: 0,
      },

      toolboxContainer: {
        borderTopColor:
          theme.colors.border,

        borderTopWidth: 1,

        padding: 10,
      },
    }),
  );