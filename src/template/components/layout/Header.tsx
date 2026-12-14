import { DrawerHeaderProps } from "@react-navigation/drawer";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@/template/components/design-system/stylistic/Text";
import { StyleSheet } from "react-native-unistyles";

import { useIsWide } from "@/template/hooks/useIsWide";
import { ToolBox } from "./ToolBox";

import {
  filterVisibleMenuRoots,
  getHeaderMenuPresentation,
} from "@/template/navigation/filterVisibleMenuRoots";

import {
  getNavigationRuntime,
} from "@/template/navigation/navigationRuntime";

import {
  selectAuthenticationMethod,
} from "@/template/state/api/apiSlice";

import {
  selectUiPreviewRoles,
} from "@/template/state/authorization/selectUiPreviewMode";

import {
  BackendMenuContextActionsV2,
} from "@/template/editor/components/BackendMenuContextActionsV2";

import type {
  MenuTree,
} from "@/template/state/navigation/menuSlice";

import {
  getIdPath,
  isDynamicMenuItem,
  selectMenu,
  setActiveMenuId,
  MenuItem,
} from "@/template/state/navigation/menuSlice";

import { useAppSelector } from "@/template/state/store/useAppSelector";
import { selectIsLoggedIn } from "@/template/state/api/apiSlice";
import { useAppDispatch } from "@/template/state/store/useAppDispatch";
import { useLinkTo } from "@react-navigation/native";
import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/template/components/design-system/themed/ThemedText";

//  Slug builder
import { buildMenuPaths } from "@/template/navigation/routing/menuPaths";

interface HeaderEntryProps {
  node: MenuItem;
  pathById: Record<number, string>;
}

function MenuLink({
  node,
  pathById,
  headerTab = false,
  selected = false,
  label,
  ...rest
}: HeaderEntryProps & any) {
  const [hovered, setHovered] = useState(false);
  const dispatch = useAppDispatch();
  const linkTo = useLinkTo();
  const { t } = useTranslation(["Drawer"]);

  styles.useVariants({ hovered });

  const path = pathById[node.menuID] ?? `/${node.menuID}`;

  return (
    <Pressable
      accessibilityRole={headerTab ? "button" : "link"}
      accessibilityState={
        headerTab ? { selected } : undefined
      }
      style={[
        headerTab && styles.headerTab,
        headerTab && selected && styles.activeHeaderTab,
      ]}
      onPress={() => {
        linkTo(path); // Slug
        dispatch(setActiveMenuId(node.menuID));
      }}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
    >
      <Text
        style={[
          styles.highlight,
          headerTab && styles.headerTabText,
          headerTab && selected && styles.activeHeaderText,
          rest.style,
        ]}
      >
        {label ?? (
          isDynamicMenuItem(node)
            ? node.caption
            : t(node.caption)
        )}
      </Text>
    </Pressable>
  );
}

function Breadcrumb({ pathById }: { pathById: Record<number, string> }) {
  const { activeMenuId, rawMenu } = useAppSelector(selectMenu);

  const activeMenuNode = rawMenu.find(({ menuID }) => menuID === activeMenuId);
  if (!activeMenuNode) return null;

  const pathIds = getIdPath(rawMenu, activeMenuNode.menuID);
  if (!pathIds) return null;

  return (
    <View style={styles.breadcrumbcontainer}>
      {pathIds
        .map((id) => rawMenu.find(({ menuID }) => menuID === id)!)
        .flatMap((node, i) => [
          <MenuLink
            node={node}
            pathById={pathById}
            key={2 * i}
            style={[
              styles.noSelect,
              i === pathIds.length - 1 &&
                styles.activeBreadcrumb,
            ]}
          />,
          <Text key={2 * i + 1} style={[styles.noSelect]}>
            /
          </Text>,
        ])
        .slice(0, -1)}
    </View>
  );
}

type HeaderProps = DrawerHeaderProps & {
  rootMenus: readonly MenuTree[];
};

export function Header({
  navigation,
  rootMenus,
}: HeaderProps) {
  const isWide = useIsWide();
  const isLoggedIn = useAppSelector(selectIsLoggedIn);

  const {
    rawMenu,
    activeMenuId,
  } = useAppSelector(selectMenu);

  const authenticationMethod =
    useAppSelector(selectAuthenticationMethod);

  const effectiveRoles =
    useAppSelector(selectUiPreviewRoles);

  const visibleRoots = filterVisibleMenuRoots(
    rootMenus,
    id => getNavigationRuntime().menu.isEnabled(
      id,
      { authenticationMethod, effectiveRoles },
    ),
  );

  const {
    headerRoots,
    remainingRoots,
    activeHeaderRoot,
  } = getHeaderMenuPresentation(
    visibleRoots,
    activeMenuId,
  );

  const { pathById } = useMemo(
    () => buildMenuPaths(rawMenu),
    [rawMenu],
  );

  // Keep the existing navigation and settings reachable.
  const navigationEntry =
    remainingRoots.find(
      root =>
        !isDynamicMenuItem(root.val) &&
        root.val.caption === "settings",
    ) ?? remainingRoots[0];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        {!isWide && (
          <Pressable
            style={styles.navButton}
            onPress={() => navigation.toggleDrawer()}
          >
            <ThemedText>{"\u2630"}</ThemedText>
          </Pressable>
        )}

        <ScrollView
          horizontal
          style={styles.headerMenuScroll}
          contentContainerStyle={styles.headerMenuRow}
          showsHorizontalScrollIndicator={false}
        >
          {isLoggedIn && headerRoots.map(root => (
            <View
              key={root.val.menuID}
              style={styles.headerMenuItem}
            >
              <MenuLink
                node={root.val}
                pathById={pathById}
                headerTab
                selected={
                  activeHeaderRoot?.val.menuID ===
                  root.val.menuID
                }
              />

              <BackendMenuContextActionsV2
                menuId={root.val.menuID}
                canAddSubmenu={true}
              />
            </View>
          ))}

          {isLoggedIn &&
            headerRoots.length > 0 &&
            navigationEntry && (
              <MenuLink
                node={navigationEntry.val}
                pathById={pathById}
                headerTab
                selected={!activeHeaderRoot}
                label={
                  remainingRoots.length > 1
                    ? "Navigation"
                    : undefined
                }
              />
            )}
        </ScrollView>

        {isWide && (
          <ToolBox isLoggedIn={isLoggedIn} />
        )}
      </View>

      <View style={styles.breadcrumbRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          <Breadcrumb pathById={pathById} />
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    paddingHorizontal: theme.info.screenMargin,
    flexDirection: "column",
    alignItems: "stretch",
    height: 92,
    borderColor: theme.colors.border,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 55,
    gap: 10,
  },
  headerMenuScroll: {
    flex: 1,
    minWidth: 0,
  },
  headerMenuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  headerMenuItem: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerTab: {
    paddingHorizontal: 14,
    height: 46,
    justifyContent: "center",
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  activeHeaderTab: {
    borderBottomColor: theme.colors.primary,
  },
  headerTabText: {
    fontSize: 16,
    fontWeight: "600",
  },
  activeHeaderText: {
    color: theme.colors.primary,
  },
  breadcrumbRow: {
    height: 36,
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },

  activeBreadcrumb: {
    fontWeight: "600",
    color: theme.colors.text,
  },
  breadcrumbcontainer: {
    flexDirection: "row",
    gap: 5,
  },
  highlight: {
    variants: {
      hovered: {
        true: {
          color: theme.colors.highlight,
        },
      },
    },
  },
  noSelect: {
    userSelect: "none",
  },
  navButtonContainer: {
    width: theme.info.screenMargin / 2,
  },
  navButton: {
    padding: 8,
  },
}));
