import {
  createAsyncThunk,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";

import type {
  TemplateRootState,
} from "@/template/state/store/templateStoreTypes";

import type {
  IconName,
} from "@/template/components/design-system/ui-elements/Icon/Icon";

import type {
  MenuItem as ApiMenuItem,
} from "@/api/implementation/Dynamic-Content-Api";

import {
  normalizeBackendMenus,
} from "./adapters/normalizeBackendMenus";

import {
  captureBackendMenuRequestIdentity,
  isCurrentBackendMenuRequest,
} from "./isCurrentBackendMenuRequest";

import {
  filterValidDynamicMenuHierarchy,
} from "./adapters/filterValidDynamicMenuHierarchy";
import type {
  AuthMethod,
} from "@/template/state/api/apiSlice";

import {
  internalSetLanguage,
} from "@/template/state/localization/languageSlice";

import {
  getNavigationRuntime,
} from "@/template/navigation/navigationRuntime";


interface BaseMenuItem<P = {}> {
  menuID: number;
  parentID?: number;
  isHeadMenu?: boolean;
  position?: number;
  caption: string;
  icon?: IconName;
  Screen?: any;
}


interface DynamicMenuItem
  extends BaseMenuItem {
  position: number;
  Screen: undefined;
}


interface StaticMenuItem<P = {}>
  extends BaseMenuItem<P> {
  position?: number;
  Screen: any;
}


export type MenuItem<P = {}> =
  | DynamicMenuItem
  | StaticMenuItem<P>;


export type MenuTree =
  MenuNode;


interface MenuNode {
  val: MenuItem;
  children: MenuNode[];
}


export interface MenuState {
  menu: MenuTree[];

  rawMenu: MenuItem[];

  /**
   * Latest menu initialization request.
   * Null invalidates all earlier responses.
   */
  pendingRequestId?: string | null;

  activeMenuId:
    number | undefined;
}


/**
 * Returns the static menu configured by the active Application.
 *
 * Visibility is resolved before the menu reaches the reducer.
 */
function getConfiguredStaticMenu(
  authenticationMethod?: AuthMethod,
): MenuItem[] {
  const {
    menu,
  } =
    getNavigationRuntime();

  return menu.items.filter(
    (item) =>
      menu.isEnabled(
        item.menuID,
        {
          authenticationMethod,
        },
      ),
  );
}


/**
 * Returns the configured default menu ID.
 *
 * The ID has already been resolved from the semantic
 * NavigationDefaultMenu value by the build-time generator.
 */
function getConfiguredDefaultMenuID():
  number | undefined {
  return getNavigationRuntime()
    .menu
    .defaultMenuID;
}


/**
 * Checks Application-specific menu visibility.
 *
 * This function must only be used outside Redux reducers.
 */
function isConfiguredMenuEnabled(
  menuID: number,
  authenticationMethod?: AuthMethod,
): boolean {
  return getNavigationRuntime()
    .menu
    .isEnabled(
      menuID,
      {
        authenticationMethod,
      },
    );
}


function addNodeToTree(
  tree: MenuTree,
  node: MenuNode,
): MenuTree {
  if (
    tree.val.menuID ===
    node.val.parentID
  ) {
    return {
      val:
        tree.val,

      children: [
        ...tree.children,
        node,
      ],
    };
  }

  return {
    val:
      tree.val,

    children:
      tree.children.map(
        (child) =>
          addNodeToTree(
            child,
            node,
          ),
      ),
  };
}


export function getDepthFromList(
  listOfNodes: MenuItem[],
  id: number,
): number {
  const item =
    listOfNodes.find(
      ({
        menuID,
      }) =>
        menuID === id,
    );

  if (!item) {
    return Number.POSITIVE_INFINITY;
  }

  if (!item.parentID) {
    return 0;
  }

  return (
    1 +
    getDepthFromList(
      listOfNodes,
      item.parentID,
    )
  );
}


export function rawListToTrees(
  items: MenuItem[],
): MenuTree[] {
  const sortedItems =
    items.toSorted(
      (
        a,
        b,
      ) =>
        getDepthFromList(
          items,
          a.menuID,
        ) -
        getDepthFromList(
          items,
          b.menuID,
        ),
    );

  return sortedItems.reduce<
    MenuTree[]
  >(
    (
      acc,
      curr,
    ) =>
      !curr.parentID
        ? [
            ...acc,
            {
              val:
                curr,

              children: [],
            },
          ]
        : acc.map(
            (node) =>
              addNodeToTree(
                node,
                {
                  val:
                    curr,

                  children: [],
                },
              ),
          ),
    [],
  );
}


/**
 * Returns the menu ID path from the root
 * to the specified menu item.
 */
export function getIdPath(
  items: MenuItem[],
  menuId: number,
): number[] | undefined {
  const node =
    items.find(
      ({
        menuID,
      }) =>
        menuID === menuId,
    );

  if (!node) {
    return undefined;
  }

  if (node.parentID) {
    const parentPath =
      getIdPath(
        items,
        node.parentID,
      );

    return parentPath
      ? [
          ...parentPath,
          menuId,
        ]
      : undefined;
  }

  return [
    menuId,
  ];
}


export function isDynamicMenuItem(
  node: MenuItem,
): node is DynamicMenuItem {
  return (
    node.Screen === undefined
  );
}


export function hasId(
  tree: MenuTree,
  id: number,
): boolean {
  return (
    tree.val.menuID === id ||
    tree.children.some(
      (child) =>
        hasId(
          child,
          id,
        ),
    )
  );
}


/**
 * Returns the first available menu item.
 *
 * Visibility has already been resolved before
 * this function is called.
 */
function getFirstUsableMenuId(
  items: MenuItem[],
): number | undefined {
  const first =
    items.find(
      (item) =>
        Boolean(
          item.menuID,
        ),
    );

  return first?.menuID;
}


/**
 * Resolves the configured default menu against
 * the currently available menu items.
 *
 * If the configured menu is not available,
 * undefined is returned so the caller may use
 * another fallback.
 */
function resolveDefaultMenuId(
  items: MenuItem[],
  defaultMenuID:
    number | undefined,
): number | undefined {
  if (
    defaultMenuID ===
      undefined
  ) {
    return undefined;
  }

  const exists =
    items.some(
      (item) =>
        item.menuID ===
        defaultMenuID,
    );

  return exists
    ? defaultMenuID
    : undefined;
}


/**
 * Merges static and dynamic menu items.
 *
 * Static menu items have precedence.
 * Visibility has already been resolved before
 * the reducer runs.
 */
function mergeMenus(
  staticMenu: MenuItem[],
  dynamicMenu: MenuItem[],
): MenuItem[] {
  const staticIds =
    new Set(
      staticMenu.map(
        (item) =>
          item.menuID,
      ),
    );

  const filteredDynamic =
    dynamicMenu.filter(
      (item) =>
        !staticIds.has(
          item.menuID,
        ),
    );

  return [
    ...staticMenu,
    ...filteredDynamic,
  ];
}


/**
 * The initial Redux state intentionally contains
 * no concrete Application menu.
 *
 * Navigation is initialized through initializeMenu
 * after the navigation runtime has been configured.
 */
const initialState:
  MenuState = {
    menu: [],

    rawMenu: [],

    activeMenuId:
      undefined,
  };


type InitializeMenuResult = {
  dynamicMenu: MenuItem[];

  staticMenu: MenuItem[];

  authenticationMethod?:
    AuthMethod;

  defaultMenuID?:
    number;
};


export const initializeMenu =
  createAsyncThunk<
    InitializeMenuResult
  >(
    "menu/initialize",

    async (
      _,
      thunkAPI,
    ) => {
      const state =
        thunkAPI.getState() as
          TemplateRootState;

      const lang =
        state.language.language;

      const authenticationMethod =
        state.api
          .authenticationMethod;

      const staticMenu =
        getConfiguredStaticMenu(
          authenticationMethod,
        );

      const defaultMenuID =
        getConfiguredDefaultMenuID();

      const requestIdentity =
        captureBackendMenuRequestIdentity(state);

      if (
        !state.api
          .isPointingToServer ||
        state.api.isLoggedIn !==
          true
      ) {
        return {
          dynamicMenu: [],
          staticMenu,
          authenticationMethod,
          defaultMenuID,
        };
      }

      try {
        const response =
          await state.api
            .dynamic_content_api
            .defaultApi
            .menuGet(
              lang,
              {
                params:
                  requestIdentity.role === null
                    ? {}
                    : { forRole: requestIdentity.role },
              },
            );

        if (
          !isCurrentBackendMenuRequest(
            thunkAPI.getState() as TemplateRootState,
            requestIdentity,
          )
        ) {
          return {
            dynamicMenu: [],
            staticMenu,
            authenticationMethod,
            defaultMenuID,
          };
        }

        const dynamicMenuCandidates =
          normalizeBackendMenus(
            response?.data as unknown,
          );


        if (
          dynamicMenuCandidates.length === 0
        ) {
          return {
            dynamicMenu: [],
            staticMenu,
            authenticationMethod,
            defaultMenuID,
          };
        }

        /**
         * Dynamic entries are filtered here,
         * before they reach the Redux reducer.
         */
        const visibleDynamicMenu =
          dynamicMenuCandidates.filter(
            (item) =>
              isConfiguredMenuEnabled(
                item.menuID,
                authenticationMethod,
              ),
          );

        const dynamicMenu:
          MenuItem[] =
          filterValidDynamicMenuHierarchy(
            visibleDynamicMenu,
            staticMenu,
          );


        return {
          dynamicMenu,
          staticMenu,
          authenticationMethod,
          defaultMenuID,
        };
      } catch (
        error
      ) {
        if (
          !isCurrentBackendMenuRequest(
            thunkAPI.getState() as TemplateRootState,
            requestIdentity,
          )
        ) {
          return {
            dynamicMenu: [],
            staticMenu,
            authenticationMethod,
            defaultMenuID,
          };
        }

        console.warn(
          "initializeMenu failed, fallback to static menu",
          error,
        );

        return {
          dynamicMenu: [],
          staticMenu,
          authenticationMethod,
          defaultMenuID,
        };
      }
    },
  );


export const updateMenu =
  createAsyncThunk(
    "menu/update",

    async (
      _,
      thunkAPI,
    ) => {
      const state =
        thunkAPI.getState() as
          TemplateRootState;

      const previousActiveMenuId =
        state.menu
          .activeMenuId;

      await thunkAPI.dispatch(
        initializeMenu(),
      );

      if (
        previousActiveMenuId ===
          undefined
      ) {
        return;
      }

      const nextState =
        thunkAPI.getState() as
          TemplateRootState;

      const stillValid =
        nextState.menu
          .rawMenu
          .some(
            (item) =>
              item.menuID ===
              previousActiveMenuId,
          );

      if (stillValid) {
        thunkAPI.dispatch(
          setActiveMenuId(
            previousActiveMenuId,
          ),
        );
      }
    },
  );


/**
 * Immediately hides dynamic backend menus.
 * Keeps previously validated static application entries.
 */
function invalidateDynamicMenu(
  state: MenuState,
): void {
  const staticMenu = state.rawMenu.filter(
    (item) => !isDynamicMenuItem(item),
  );

  state.pendingRequestId = null;
  state.rawMenu = staticMenu;
  state.menu = rawListToTrees(staticMenu);

  if (
    !staticMenu.some(
      (item) => item.menuID === state.activeMenuId,
    )
  ) {
    state.activeMenuId =
      getFirstUsableMenuId(staticMenu);
  }
}

type ReplaceWithStaticMenuPayload = {
  items: MenuItem[];

  defaultMenuID?:
    number;
};


export const menuSlice =
  createSlice({
    name:
      "menu",

    initialState,

    reducers: {
      setActiveMenuId: (
        state,
        action:
          PayloadAction<
            number
          >,
      ) => {
        state.activeMenuId =
          action.payload;
      },

      /**
       * Internal pure reducer.
       *
       * Navigation runtime values are resolved
       * before this action reaches the reducer.
       */
      replaceWithStaticMenu: (
        state,
        action:
          PayloadAction<
            ReplaceWithStaticMenuPayload
          >,
      ) => {
        const {
          items:
            staticMenu,

          defaultMenuID,
        } =
          action.payload;

        state.pendingRequestId = null;

        state.rawMenu =
          staticMenu;

        state.menu =
          rawListToTrees(
            staticMenu,
          );

        state.activeMenuId =
          resolveDefaultMenuId(
            staticMenu,
            defaultMenuID,
          ) ??
          getFirstUsableMenuId(
            staticMenu,
          );
      },
    },

    extraReducers: (
      builder,
    ) => {
      builder.addCase(
        initializeMenu.pending,
        (state, action) => {
          invalidateDynamicMenu(state);
          state.pendingRequestId =
            action.meta.requestId;
        },
      );

      builder.addCase(
        initializeMenu
          .fulfilled,
        (
          state,
          action,
        ) => {
          if (
            state.pendingRequestId !== undefined &&
            action.meta?.requestId !==
              state.pendingRequestId
          ) {
            return;
          }

          state.pendingRequestId = null;

          const {
            dynamicMenu,
            staticMenu,
            defaultMenuID,
          } =
            action.payload;

          state.rawMenu =
            mergeMenus(
              staticMenu,
              dynamicMenu,
            );

          state.menu =
            rawListToTrees(
              state.rawMenu,
            );

          const stillValid =
            state.rawMenu.some(
              (item) =>
                item.menuID ===
                state.activeMenuId,
            );

          if (!stillValid) {
            state.activeMenuId =
              resolveDefaultMenuId(
                state.rawMenu,
                defaultMenuID,
              ) ??
              getFirstUsableMenuId(
                state.rawMenu,
              );
          }
        },
      );

      builder.addCase(
        internalSetLanguage,
        (state) => {
          invalidateDynamicMenu(state);
        },
      );

      const invalidateActions = new Set([
        "groupRoles/selectGroupRole",
        "groupRoles/selectPublicGroupView",
        "groupRoles/groupRolesRequested",
        "groupRoles/groupRolesReceived",
        "groupRoles/groupRolesFailed",
        "groupRoles/resetGroupRoles",
        "backendRoles/backendRolesRequested",
        "backendRoles/backendRolesReceived",
        "backendRoles/backendRolesFailed",
        "backendRoles/backendRolesReset",
        "api/initialize/pending",
        "api/setIpAsync/pending",
        "api/switchServer/pending",
        "api/login/pending",
        "api/setConnectionLocal",
        "api/setJwtLocal",
        "api/logoutLocal",
        "api/logoutAsync/pending",
        "api/resetAuthAfterConfigurationChange/pending",
      ]);

      builder.addMatcher(
        (action) => invalidateActions.has(action.type),
        (state) => {
          invalidateDynamicMenu(state);
        },
      );
    },
  });


const {
  setActiveMenuId,
  replaceWithStaticMenu,
} =
  menuSlice.actions;


export {
  setActiveMenuId,
};


/**
 * Public compatibility action creator.
 *
 * Existing callers may continue to use:
 *
 * dispatch(clearMenu());
 * dispatch(clearMenu(authenticationMethod));
 *
 * Navigation runtime access happens before the
 * Redux reducer is executed.
 */
export function clearMenu(
  authenticationMethod?: AuthMethod,
) {
  const staticMenu =
    getConfiguredStaticMenu(
      authenticationMethod,
    );

  const defaultMenuID =
    getConfiguredDefaultMenuID();

  return replaceWithStaticMenu({
    items:
      staticMenu,

    defaultMenuID,
  });
}


export const selectMenu = (
  state: TemplateRootState,
) =>
  state.menu;


export default menuSlice.reducer;
