import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { jwtDecode } from "jwt-decode";

import {
  clearRoleSelection,
} from "@/template/state/authorization/roleSelectionStorage";
import type { AuthMethod } from "@/core/authentication/types";
import { resolveRuntimeBaseUrl } from "@/core/server/runtimeBaseUrl";
import { resolveProductionBrowserOrigin } from "@/core/server/productionBrowserOrigin";
import {
  getApplicationMode,
  type ApplicationMode,
}  from "@/core/runtime/applicationMode";;
import type { TemplateRootState } from "@/template/state/store/templateStoreTypes";
import { setReady } from "@/template/state/bootstrap/readySlice";
import {
  AdminsApi,
  Configuration as RestApiConfiguration,
  InfoApi,
  UserApi,
} from "@/api/implementation/AWB-RestAPI";
import {
  Configuration as DynamicContentApiConfiguration,
  DefaultApi,
} from "@/api/implementation/Dynamic-Content-Api";
import { clearMenu, initializeMenu } from "@/template/state/navigation/menuSlice";
import { createDynamicContentApiV2 } from "./createDynamicContentApiV2";
import type { DefaultApi as DynamicContentApiV2 } from "@/api/implementation/Dynamic-Content-Api-V2";

const ipKey = "ip" as const;
const jwtKey = "jwt" as const;
export const jwtByServerKey = "jwtByServer" as const;
const serversKey = "servers" as const;
export type { AuthMethod };
type JwtByServer = Record<string, string>;

const defaultAuthenticationMethod: AuthMethod = "unknown";
const defaultJwt: string | null = null;

function getRuntimeDefaultIp() {
  const productionOrigin =
    resolveProductionBrowserOrigin();

  if (productionOrigin) {
    return productionOrigin;
  }

  if (typeof window !== "undefined") {
    const origin = window.location.origin;

    const isRealWebServer =
      origin &&
      !origin.includes("localhost") &&
      !origin.includes("127.0.0.1");

    if (isRealWebServer) {
      return origin;
    }
  }

  return __DEV__
    ? process.env.EXPO_PUBLIC_DEFAULT_DEV_IP ?? ""
    : process.env.EXPO_PUBLIC_DEFAULT_PROD_IP ?? "";
}

const fallbackDefaultIp: string = getRuntimeDefaultIp();

export function normalizeBaseUrl(url: string): string {
  return (url ?? "").trim().replace(/\/+$/, "");
}

export async function loadJwtByServer(): Promise<JwtByServer> {
  const raw = await AsyncStorage.getItem(jwtByServerKey);

  if (!raw) return {};

  try {
    return JSON.parse(raw) as JwtByServer;
  } catch {
    return {};
  }
}

let jwtByServerWriteQueue: Promise<void> = Promise.resolve();

function serializeJwtByServerWrite(
  operation: () => Promise<void>,
): Promise<void> {
  const result = jwtByServerWriteQueue.then(operation, operation);
  jwtByServerWriteQueue = result.catch(() => undefined);
  return result;
}

export async function saveJwtByServer(map: JwtByServer): Promise<void> {
  await serializeJwtByServerWrite(async () => {
    await AsyncStorage.setItem(jwtByServerKey, JSON.stringify(map));
  });
}

export async function getJwtForServer(baseUrl: string): Promise<string | null> {
  const normalized = normalizeBaseUrl(baseUrl);
  const jwtByServer = await loadJwtByServer();
  return jwtByServer[normalized] ?? null;
}

export async function setJwtForServer(
  baseUrl: string,
  jwt: string | null,
): Promise<void> {
  const normalized = normalizeBaseUrl(baseUrl);

  await serializeJwtByServerWrite(async () => {
    const jwtByServer = await loadJwtByServer();

    if (jwt) {
      jwtByServer[normalized] = jwt;
    } else {
      delete jwtByServer[normalized];
    }

    await AsyncStorage.setItem(
      jwtByServerKey,
      JSON.stringify(jwtByServer),
    );
  });
}

async function loadSelectedServerBaseUrl(): Promise<string | null> {
  const raw = await AsyncStorage.getItem(serversKey);

  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as {
      servers?: Array<{ id: string; baseUrl: string }>;
      selectedServerId?: string;
    };

    const servers = Array.isArray(parsed?.servers) ? parsed.servers : [];
    const selectedServerId =
      typeof parsed?.selectedServerId === "string"
        ? parsed.selectedServerId
        : null;

    if (!selectedServerId) return null;

    const selected = servers.find((server) => server.id === selectedServerId);

    return selected?.baseUrl ? normalizeBaseUrl(selected.baseUrl) : null;
  } catch {
    return null;
  }
}

function resolveActiveApiBaseUrl(params: {
  mode: ApplicationMode;
  runtimeBaseUrl: string | null;
  storedIp: string | null;
  selectedServerBaseUrl: string | null;
  fallbackBaseUrl: string;
}): string {
  return normalizeBaseUrl(
    params.selectedServerBaseUrl ??
      params.runtimeBaseUrl ??
      params.storedIp ??
      params.fallbackBaseUrl,
  );
}

function getInitialBaseUrl(): string {
  return resolveActiveApiBaseUrl({
    mode: getApplicationMode(),
    runtimeBaseUrl:
      resolveProductionBrowserOrigin() ??
      resolveRuntimeBaseUrl(),
    storedIp: null,
    selectedServerBaseUrl: null,
    fallbackBaseUrl: fallbackDefaultIp,
  });
}

function makeRestConf(params: {
  baseUrl: string;
  jwt: string | null;
  authenticationMethod: AuthMethod;
}): RestApiConfiguration {
  const baseUrl = normalizeBaseUrl(params.baseUrl);
  const isJsonMime = new RestApiConfiguration().isJsonMime;

  const headers =
    params.authenticationMethod === "jwt" && params.jwt
      ? { Authorization: `Bearer ${params.jwt}` }
      : undefined;

  return {
    isJsonMime,
    basePath: `${baseUrl}/api`,
    baseOptions: {
      withCredentials: true,
      ...(headers ? { headers } : {}),
    },
  };
}

function makeDynamicConf(params: {
  baseUrl: string;
  jwt: string | null;
  authenticationMethod: AuthMethod;
}): DynamicContentApiConfiguration {
  const baseUrl = normalizeBaseUrl(params.baseUrl);
  const isJsonMime = new DynamicContentApiConfiguration().isJsonMime;

  const headers =
    params.authenticationMethod === "jwt" && params.jwt
      ? { Authorization: `Bearer ${params.jwt}` }
      : undefined;

  return {
    isJsonMime,
    basePath: `${baseUrl}/dc`,
    baseOptions: {
      withCredentials: true,
      ...(headers ? { headers } : {}),
    },
  };
}

function buildApis(params: {
  baseUrl: string;
  jwt: string | null;
  authenticationMethod: AuthMethod;
}) {
  const restConf = makeRestConf(params);
  const dcConf = makeDynamicConf(params);

  return {
    awb_rest_api: {
      adminsApi: new AdminsApi(restConf),
      userApi: new UserApi(restConf),
      infoApi: new InfoApi(restConf),
    },
    dynamic_content_api: {
      defaultApi: new DefaultApi(dcConf),
    },
    dynamic_content_api_v2: {
      defaultApi: createDynamicContentApiV2(dcConf),
    },
  };
}

function isRedirectStatus(status?: number): boolean {
  return (
    status === 301 ||
    status === 302 ||
    status === 303 ||
    status === 307 ||
    status === 308
  );
}

export async function fetchAppSettings(
  baseUrl: string,
  jwt?: string | null,
): Promise<Response> {
  const base = normalizeBaseUrl(baseUrl);

  return fetch(`${base}/api/app/settings/get`, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    redirect: "manual",
    headers: {
      Accept: "application/json",
      ...(jwt
        ? {
            Authorization: `Bearer ${jwt}`,
          }
        : {}),
    },
  });
}

async function fetchAlive(baseUrl: string): Promise<Response> {
  const base = normalizeBaseUrl(baseUrl);

  return fetch(`${base}/api/alive`, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    redirect: "manual",
    headers: {
      Accept: "application/json",
    },
  });
}

function normalizeAuthenticationMethod(value: unknown): AuthMethod {
  if (typeof value !== "string") return "unknown";

  const normalized = value.trim().toLowerCase();

  if (
    normalized === "oidc" ||
    normalized === "openid" ||
    normalized === "oidcsecurityhandler"
  ) {
    return "oidc";
  }

  if (
    normalized === "jwt" ||
    normalized === "jwtsingleusesecurityhandler" ||
    normalized === "jwtsingleusersecurityhandler"
  ) {
    return "jwt";
  }

  return "unknown";
}

async function detectServerAndMode(baseUrl: string): Promise<{
  isPointingToServer: boolean;
  authenticationMethod: AuthMethod;
  isBaseMode: boolean;
  authenticated: boolean;
}> {
  const base = normalizeBaseUrl(baseUrl);

  try {
    const response = await fetchAppSettings(base);

    const status = response.status;
    const contentType = response.headers.get("content-type") ?? "";

    if (status === 401 || status === 403) {
      return {
        isPointingToServer: true,
        authenticationMethod: "jwt",
        isBaseMode: false,
        authenticated: false,
      };
    }

    if (isRedirectStatus(status) || response.type === "opaqueredirect") {
      return {
        isPointingToServer: true,
        authenticationMethod: "oidc",
        isBaseMode: true,
        authenticated: false,
      };
    }

    if (status !== 200) {
      return {
        isPointingToServer: false,
        authenticationMethod: "unknown",
        isBaseMode: false,
        authenticated: false,
      };
    }

    if (!contentType.toLowerCase().includes("application/json")) {
      return {
        isPointingToServer: true,
        authenticationMethod: "oidc",
        isBaseMode: true,
        authenticated: false,
      };
    }

    const data = await response.json();

    const entries = Array.isArray((data as any)?.propertyEntries)
      ? (data as any).propertyEntries
      : [];

    const authenticationMethodRaw = entries.find(
      (entry: any) => entry?.key === "_AuthenticationMethod",
    )?.value;

    const authCfgRaw = entries.find(
      (entry: any) => entry?.key === "_ServerWideSecurityConfiguration",
    )?.value;

    const authenticatedRaw = entries.find(
      (entry: any) => entry?.key === "_Authenticated",
    )?.value;

    const hasSessionId = entries.some(
      (entry: any) => entry?.key === "_session.id",
    );

    const hasSessionPathParameter = entries.some(
      (entry: any) => entry?.key === "_session.pathParameter",
    );

    const hasOidcParameter = entries.some((entry: any) => {
      const key = String(entry?.key ?? "").toLowerCase();
      return key.startsWith("_oidc.");
    });

    const hasOidcBearer = entries.some(
      (entry: any) =>
        entry?.key === "_oidc.bearer" ||
        entry?.key === "_oidc.access_token",
    );

    const authenticated =
      typeof authenticatedRaw === "boolean"
        ? authenticatedRaw
        : String(authenticatedRaw).toLowerCase() === "true";

    let authenticationMethod: AuthMethod =
      normalizeAuthenticationMethod(authenticationMethodRaw);

    if (authenticationMethod === "unknown") {
      authenticationMethod = normalizeAuthenticationMethod(authCfgRaw);
    }

    if (
      authenticationMethod === "unknown" &&
      (hasSessionId ||
        hasSessionPathParameter ||
        hasOidcParameter ||
        hasOidcBearer)
    ) {
      authenticationMethod = "oidc";
    }

    console.log(
      "[DETECT SERVER] _AuthenticationMethod:",
      authenticationMethodRaw,
    );
    console.log("[DETECT SERVER] authenticationMethod:", authenticationMethod);

    return {
      isPointingToServer: true,
      authenticationMethod,
      isBaseMode: authenticated === false,
      authenticated,
    };
  } catch {
    return {
      isPointingToServer: false,
      authenticationMethod: "unknown",
      isBaseMode: false,
      authenticated: false,
    };
  }
}

function isJwtStillValid(jwt: string | null): boolean {
  if (!jwt) return false;

  try {
    const decoded: any = jwtDecode(jwt);
    const expMs = (decoded?.exp ?? 0) * 1000;
    return expMs > Date.now();
  } catch {
    return false;
  }
}

function computeLoggedIn(params: {
  authenticationMethod: AuthMethod;
  jwt: string | null;
  authenticated?: boolean;
}): boolean {
  if (params.authenticationMethod === "oidc") {
    return params.authenticated === true;
  }

  if (params.authenticationMethod === "jwt") {
    return isJwtStillValid(params.jwt);
  }

  return params.authenticated === true || isJwtStillValid(params.jwt);
}

export interface ApiState {
  awb_rest_api: {
    adminsApi: AdminsApi;
    userApi: UserApi;
    infoApi: InfoApi;
  };
  dynamic_content_api: {
    defaultApi: DefaultApi;
  };
  dynamic_content_api_v2: {
    defaultApi: DynamicContentApiV2;
  };

  authenticationMethod: AuthMethod;
  ip: string;
  jwt: string | null;
  authGeneration: number;

  isLoggedIn: boolean;
  isPointingToServer: boolean;
  isBaseMode: boolean;
  isSwitchingServer: boolean;
  isLoggingOut: boolean;
  isLogoutDialogOpen: boolean;
}

export const initializeApi = createAsyncThunk(
  "api/initialize",
  async (): Promise<ApiState> => {
    const storedIp = await AsyncStorage.getItem(ipKey);
    const jwtByServer = await loadJwtByServer();
    const selectedServerBaseUrl = await loadSelectedServerBaseUrl();

    const runtimeBaseUrl =
      resolveProductionBrowserOrigin() ??
      resolveRuntimeBaseUrl();
    const applicationMode = getApplicationMode();

    const ip = resolveActiveApiBaseUrl({
      mode: applicationMode,
      runtimeBaseUrl,
      storedIp,
      selectedServerBaseUrl,
      fallbackBaseUrl: fallbackDefaultIp,
    });

    const jwt = (jwtByServer[ip] ?? defaultJwt) as string | null;

    const {
      isPointingToServer,
      authenticationMethod,
      isBaseMode,
      authenticated,
    } = await detectServerAndMode(ip);

    const nextJwt = authenticationMethod === "oidc" ? null : jwt;

    const apis = buildApis({
      baseUrl: ip,
      jwt: nextJwt,
      authenticationMethod,
    });

    const isLoggedIn = computeLoggedIn({
      authenticationMethod,
      jwt: nextJwt,
      authenticated,
    });

    await AsyncStorage.setItem(ipKey, ip);

    if (nextJwt) {
      await AsyncStorage.setItem(jwtKey, nextJwt);
    } else {
      await AsyncStorage.removeItem(jwtKey);
    }

    if (authenticationMethod === "oidc") {
      await setJwtForServer(ip, null);
    }

    return {
      ...apis,
      authenticationMethod,
      ip,
      jwt: nextJwt,
      authGeneration: 0,
      isLoggedIn,
      isPointingToServer,
      isBaseMode,
      isSwitchingServer: false,
      isLoggingOut: false,
      isLogoutDialogOpen: false,
    };
  },
);

export const setIpAsync = createAsyncThunk(
  "api/setIpAsync",
  async (rawIp: string, thunkAPI) => {
    const ip = normalizeBaseUrl(rawIp);
    let jwt = await getJwtForServer(ip);

    const {
      isPointingToServer,
      authenticationMethod,
      isBaseMode,
      authenticated,
    } = await detectServerAndMode(ip);

    if (authenticationMethod === "oidc") {
      jwt = null;
      await setJwtForServer(ip, null);
    }

    await AsyncStorage.setItem(ipKey, ip);

    thunkAPI.dispatch(
      setConnectionLocal({
        ip,
        jwt,
        isPointingToServer,
        authenticationMethod,
        isBaseMode,
        authenticated,
      }),
    );

    if (jwt) {
      await AsyncStorage.setItem(jwtKey, jwt);
    } else {
      await AsyncStorage.removeItem(jwtKey);
    }

    return {
      ip,
      isPointingToServer,
      authenticationMethod,
      isBaseMode,
    };
  },
);

export const refreshServerStatus = createAsyncThunk(
  "api/refreshServerStatus",
  async (_, thunkAPI) => {
    const state = thunkAPI.getState() as TemplateRootState;

    if (state.api.isSwitchingServer) {
      return {
        isPointingToServer: state.api.isPointingToServer,
        skipped: true,
      };
    }

    const ip = normalizeBaseUrl(state.api.ip);

    if (!ip) {
      return {
        isPointingToServer: false,
        skipped: false,
      };
    }

    try {
      const response = await fetchAlive(ip);

      return {
        isPointingToServer:
          response.ok ||
          response.status === 401 ||
          response.status === 403 ||
          isRedirectStatus(response.status) ||
          response.type === "opaqueredirect",
        skipped: false,
      };
    } catch {
      return {
        isPointingToServer: false,
        skipped: false,
      };
    }
  },
);

export function extractBearerToken(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const match = value.match(/Bearer\s+(.+)/i);
  return match?.[1]?.trim() ?? null;
}

export async function loginWithBasic(params: {
  baseUrl: string;
  basic: string;
  credentials?: RequestCredentials;
}): Promise<{
  response: Response;
  bearerToken: string | null;
  bodyText: string;
}> {
  const baseUrl = normalizeBaseUrl(params.baseUrl);

  const response = await fetch(`${baseUrl}/api/user/login`, {
    method: "GET",
    cache: "no-store",
    credentials: params.credentials ?? "include",
    headers: {
      Authorization: `Basic ${params.basic}`,
      Accept: "application/json",
    },
  });

  const header =
    response.headers.get("www-authenticate") ??
    response.headers.get("WWW-Authenticate") ??
    response.headers.get("authorization") ??
    response.headers.get("Authorization");

  const bodyText = await response.text();
  const bearerToken =
    extractBearerToken(header) ?? extractBearerToken(bodyText);

  return {
    response,
    bearerToken,
    bodyText,
  };
}

export const login = createAsyncThunk(
  "api/login",
  async (payload: { jwt: string; baseUrl?: string }, thunkAPI) => {
    const state = thunkAPI.getState() as TemplateRootState;
    const currentIp = normalizeBaseUrl(payload.baseUrl ?? state.api.ip);

    await setJwtForServer(currentIp, payload.jwt);
    await AsyncStorage.setItem(jwtKey, payload.jwt);
    await AsyncStorage.setItem(ipKey, currentIp);

    thunkAPI.dispatch(
      setConnectionLocal({
        ip: currentIp,
        jwt: payload.jwt,
        isPointingToServer: state.api.isPointingToServer,
        authenticationMethod: state.api.authenticationMethod,
        isBaseMode: false,
        authenticated: true,
      }),
    );

    await thunkAPI.dispatch(initializeMenu());
  },
);

async function logoutFromServer(params: {
  baseUrl: string;
  jwt: string | null;
  authenticationMethod: AuthMethod;
}): Promise<void> {
  const baseUrl = normalizeBaseUrl(params.baseUrl);

  if (!baseUrl) {
    return;
  }

  const isJwt = params.authenticationMethod === "jwt";

  const response = await fetch(`${baseUrl}/api/user/logout`, {
    method: "GET",
    cache: "no-store",
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(isJwt && params.jwt
        ? {
            Authorization: `Bearer ${params.jwt}`,
          }
        : {}),
    },
  });

  if (!response.ok && response.status !== 401 && response.status !== 403) {
    throw new Error(`Server-Logout fehlgeschlagen: ${response.status}`);
  }
}

export const logoutAsync = createAsyncThunk(
  "api/logoutAsync",
  async (_, thunkAPI) => {
    const state = thunkAPI.getState() as TemplateRootState;

    const currentIp = normalizeBaseUrl(state.api.ip);
    const jwt = state.api.jwt;
    const authenticationMethod = state.api.authenticationMethod;

    const isWeb = typeof window !== "undefined";

    /*
     * OIDC-Erkennung:
     * - oidc ist eindeutig OIDC
     * - unknown ohne JWT behandeln wir ebenfalls wie OIDC,
     *   weil OIDC über Cookie läuft und kein Frontend-JWT hat.
     */
    const isOidcLogout =
      authenticationMethod === "oidc" ||
      (authenticationMethod === "unknown" && !jwt);

    thunkAPI.dispatch(setIsLoggingOut(true));

    /*
     * WICHTIG für OIDC:
     *
     * Bei OIDC darf der Logout nicht per fetch abgeschlossen werden,
     * weil fetch zwar den Request ausführt, aber den Browser nicht sichtbar
     * zur Keycloak-/EnFlexIT-Seite weiterleitet.
     *
     * Deshalb hier echte Browser-Navigation.
     *
     * Außerdem KEIN logoutLocal(), KEIN clearMenu(), KEIN lokaler Login-Screen.
     */
    if (isWeb && isOidcLogout && currentIp) {
      const logoutUrl = `${currentIp}/api/user/logout`;

      window.location.assign(logoutUrl);

      /*
       * Die Seite navigiert jetzt weg.
       * Wir halten den Thunk absichtlich offen, damit kein finally mehr
       * den lokalen Zustand zurücksetzt und kurz der lokale Login erscheint.
       */
      await new Promise<void>(() => {});
      return;
    }

    try {
      /*
       * JWT oder Nicht-Web:
       * Server-Logout vor lokalem Logout ausführen,
       * solange JWT/Cookie noch vorhanden ist.
       */
      if (currentIp) {
        try {
          await logoutFromServer({
            baseUrl: currentIp,
            jwt,
            authenticationMethod,
          });
        } catch (error) {
          console.warn("[LOGOUT] Server-Logout fehlgeschlagen", error);
        }
      }

      await setJwtForServer(currentIp, null);
      await AsyncStorage.removeItem(jwtKey);

      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(
          `postLoginAutoReloadChecked::${currentIp}`,
        );
      }

      clearRoleSelection();
      thunkAPI.dispatch(logoutLocal());
      thunkAPI.dispatch(clearMenu());
    } finally {
      thunkAPI.dispatch(setIsLoggingOut(false));
      thunkAPI.dispatch(setIsLogoutDialogOpen(false));
    }
  },
);
export const resetAuthAfterConfigurationChange = createAsyncThunk(
  "api/resetAuthAfterConfigurationChange",
  async (payload: { baseUrl?: string } | undefined, thunkAPI) => {
    const state = thunkAPI.getState() as TemplateRootState;

    const currentIp = normalizeBaseUrl(state.api.ip);
    const targetIp = normalizeBaseUrl(payload?.baseUrl ?? state.api.ip);

    try {
      /**
       * Wichtig:
       * Kein Server-Logout.
       *
       * Nach einem Konfigurationswechsel kann sich die Auth-Methode ändern
       * z. B. JWT -> OIDC oder OIDC -> JWT.
       * Ein Aufruf von /api/user/logout kann dann 401 oder OIDC-Fehler erzeugen.
       */

      await setJwtForServer(currentIp, null);

      if (targetIp && targetIp !== currentIp) {
        await setJwtForServer(targetIp, null);
      }

      await AsyncStorage.removeItem(jwtKey);

      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(
          `postLoginAutoReloadChecked::${currentIp}`,
        );

        if (targetIp && targetIp !== currentIp) {
          window.sessionStorage.removeItem(
            `postLoginAutoReloadChecked::${targetIp}`,
          );
        }
      }

      clearRoleSelection();
      thunkAPI.dispatch(logoutLocal());
      thunkAPI.dispatch(clearMenu());
      thunkAPI.dispatch(setIsLogoutDialogOpen(false));
      thunkAPI.dispatch(setIsLoggingOut(false));
    } catch (error) {
      console.warn(
        "[CONFIG UPLOAD] Local auth reset after configuration change failed",
        error,
      );

      clearRoleSelection();
      thunkAPI.dispatch(logoutLocal());
      thunkAPI.dispatch(clearMenu());
      thunkAPI.dispatch(setIsLogoutDialogOpen(false));
      thunkAPI.dispatch(setIsLoggingOut(false));
    }
  },
);
type SwitchServerArg =
  | string
  | {
      url: string;
      initializeMenu?: boolean;
      providedJwt?: string | null;
    };

export const switchServer = createAsyncThunk(
  "api/switchServer",
  async (arg: SwitchServerArg, thunkAPI) => {
    thunkAPI.dispatch(setReady(false));

    try {
      const rawUrl = typeof arg === "string" ? arg : arg.url;
      const initializeMenuAfter =
        typeof arg === "string" ? true : arg.initializeMenu !== false;
      const providedJwt =
        typeof arg === "string" ? undefined : arg.providedJwt;

      const newUrl = normalizeBaseUrl(rawUrl);

      let nextJwt: string | null;

      if (providedJwt !== undefined) {
        nextJwt = providedJwt;
        await setJwtForServer(newUrl, providedJwt);
      } else {
        nextJwt = await getJwtForServer(newUrl);
      }

      const {
        isPointingToServer,
        authenticationMethod,
        isBaseMode,
        authenticated,
      } = await detectServerAndMode(newUrl);

      if (authenticationMethod === "oidc") {
        nextJwt = null;
        await setJwtForServer(newUrl, null);
      }

      await AsyncStorage.setItem(ipKey, newUrl);

      if (nextJwt) {
        await AsyncStorage.setItem(jwtKey, nextJwt);
      } else {
        await AsyncStorage.removeItem(jwtKey);
      }

      thunkAPI.dispatch(clearMenu());

      thunkAPI.dispatch(
        setConnectionLocal({
          ip: newUrl,
          jwt: nextJwt,
          isPointingToServer,
          authenticationMethod,
          isBaseMode,
          authenticated,
        }),
      );

      const nextLoggedIn = computeLoggedIn({
        authenticationMethod,
        jwt: nextJwt,
        authenticated,
      });

      if (initializeMenuAfter && nextLoggedIn) {
        await thunkAPI.dispatch(initializeMenu());
      }
    } finally {
      thunkAPI.dispatch(setReady(true));
    }
  },
);

const initialBaseUrl = getInitialBaseUrl();

const initialApis = buildApis({
  baseUrl: initialBaseUrl,
  jwt: defaultJwt,
  authenticationMethod: defaultAuthenticationMethod,
});

const initialState: ApiState = {
  ...initialApis,
  authenticationMethod: defaultAuthenticationMethod,
  ip: initialBaseUrl,
  jwt: defaultJwt,
  authGeneration: 0,
  isLoggedIn: false,
  isPointingToServer: false,
  isBaseMode: false,
  isSwitchingServer: false,
  isLoggingOut: false,
  isLogoutDialogOpen: false,
};

  export const apiSlice = createSlice({
    name: "api",
    initialState,
    reducers: {
      setConnectionLocal: (
        state,
        action: PayloadAction<{
          ip: string;
          jwt: string | null;
          isPointingToServer: boolean;
          authenticationMethod: AuthMethod;
          isBaseMode: boolean;
          authenticated: boolean;
        }>,
      ) => {
        state.authGeneration += 1;
        state.ip = action.payload.ip;
        state.isPointingToServer = action.payload.isPointingToServer;
        state.authenticationMethod = action.payload.authenticationMethod;
        state.isBaseMode = action.payload.isBaseMode;
        state.jwt = action.payload.jwt;

        const apis = buildApis({
          baseUrl: action.payload.ip,
          jwt: action.payload.jwt,
          authenticationMethod: action.payload.authenticationMethod,
        });

        state.awb_rest_api = apis.awb_rest_api;
        state.dynamic_content_api = apis.dynamic_content_api;
        state.dynamic_content_api_v2 = apis.dynamic_content_api_v2;
      state.isLoggedIn = computeLoggedIn({
          authenticationMethod: action.payload.authenticationMethod,
          jwt: action.payload.jwt,
          authenticated: action.payload.authenticated,
        });
      },

      setJwtLocal: (state, action: PayloadAction<string | null>) => {
        if (state.jwt === action.payload) return;

        state.jwt = action.payload;

        const apis = buildApis({
          baseUrl: state.ip,
          jwt: action.payload,
          authenticationMethod: state.authenticationMethod,
        });

        state.awb_rest_api = apis.awb_rest_api;
        state.dynamic_content_api = apis.dynamic_content_api;
        state.dynamic_content_api_v2 = apis.dynamic_content_api_v2;

       state.isLoggedIn = computeLoggedIn({
        authenticationMethod: state.authenticationMethod,
        jwt: action.payload,
      });
      },

      rotateJwtLocal: (state, action: PayloadAction<string | null>) => {
        if (state.jwt === action.payload) return;

        state.jwt = action.payload;

        const apis = buildApis({
          baseUrl: state.ip,
          jwt: action.payload,
          authenticationMethod: state.authenticationMethod,
        });

        state.awb_rest_api = apis.awb_rest_api;
        state.dynamic_content_api = apis.dynamic_content_api;
        state.dynamic_content_api_v2 = apis.dynamic_content_api_v2;

       state.isLoggedIn = computeLoggedIn({
        authenticationMethod: state.authenticationMethod,
        jwt: action.payload,
      });
      },

      logoutLocal: (state) => {
        state.authGeneration += 1;
        state.isLoggedIn = false;
        state.jwt = null;

        const apis = buildApis({
          baseUrl: state.ip,
          jwt: null,
          authenticationMethod: state.authenticationMethod,
        });

        state.awb_rest_api = apis.awb_rest_api;
        state.dynamic_content_api = apis.dynamic_content_api;
        state.dynamic_content_api_v2 = apis.dynamic_content_api_v2;
      },

      setIsLoggingOut: (state, action: PayloadAction<boolean>) => {
        state.isLoggingOut = action.payload;
      },

      setIsLogoutDialogOpen: (state, action: PayloadAction<boolean>) => {
        state.isLogoutDialogOpen = action.payload;
      },
    },
    extraReducers: (builder) => {
      builder.addCase(initializeApi.pending, (state) => {
        state.authGeneration += 1;
      });

      builder.addCase(login.pending, (state) => {
        state.authGeneration += 1;
      });

      builder.addCase(logoutAsync.pending, (state) => {
        state.authGeneration += 1;
      });
      builder.addCase(initializeApi.fulfilled, (state, action) => {
        state.authenticationMethod = action.payload.authenticationMethod;
        state.awb_rest_api = action.payload.awb_rest_api;
        state.dynamic_content_api = action.payload.dynamic_content_api;
        state.dynamic_content_api_v2 = action.payload.dynamic_content_api_v2;

        state.ip = action.payload.ip;
        state.jwt = action.payload.jwt;

        state.isLoggedIn = action.payload.isLoggedIn;
        state.isPointingToServer = action.payload.isPointingToServer;
        state.isBaseMode = action.payload.isBaseMode;
        state.isSwitchingServer = false;
      });

      builder.addCase(login.fulfilled, (state) => {
        state.isLoggedIn = true;
        state.isBaseMode = false;
      });

      builder.addCase(resetAuthAfterConfigurationChange.pending, (state) => {
        state.authGeneration += 1;
        state.isLoggingOut = true;
      });

      builder.addCase(resetAuthAfterConfigurationChange.fulfilled, (state) => {
        state.isLoggingOut = false;
      });

      builder.addCase(resetAuthAfterConfigurationChange.rejected, (state) => {
        state.isLoggingOut = false;
      });

      builder.addCase(setIpAsync.pending, (state) => {
        state.authGeneration += 1;
        state.isSwitchingServer = true;
      });

      builder.addCase(setIpAsync.fulfilled, (state) => {
        state.isSwitchingServer = false;
      });

      builder.addCase(setIpAsync.rejected, (state) => {
        state.isSwitchingServer = false;
      });

      builder.addCase(switchServer.pending, (state) => {
        state.authGeneration += 1;
        state.isSwitchingServer = true;
      });

      builder.addCase(switchServer.fulfilled, (state) => {
        state.isSwitchingServer = false;
      });

      builder.addCase(switchServer.rejected, (state) => {
        state.isSwitchingServer = false;
      });

      builder.addCase(refreshServerStatus.fulfilled, (state, action) => {
        state.isPointingToServer = action.payload.isPointingToServer;
      });
    },
  });

  export const {
    setConnectionLocal,
    setJwtLocal,
  rotateJwtLocal,
    logoutLocal,
    setIsLoggingOut,
    setIsLogoutDialogOpen,
  } = apiSlice.actions;

  export const selectApi = (state: TemplateRootState) => state.api;
  export const selectJwt = (state: TemplateRootState) => state.api.jwt;
  export const selectIp = (state: TemplateRootState) => state.api.ip;
  export const selectAuthenticationMethod = (state: TemplateRootState) =>
    state.api.authenticationMethod;

  export const selectIsLoggedIn = (state: TemplateRootState) => state.api.isLoggedIn;
  export const selectIsPointingToServer = (state: TemplateRootState) =>
    state.api.isPointingToServer;
  export const selectIsBaseMode = (state: TemplateRootState) => state.api.isBaseMode;
  export const selectIsSwitchingServer = (state: TemplateRootState) =>
    state.api.isSwitchingServer;
  export const selectIsLoggingOut = (state: TemplateRootState) => state.api.isLoggingOut;
  export const selectIsLogoutDialogOpen = (state: TemplateRootState) =>
    state.api.isLogoutDialogOpen;

  export const selectIsBaseModule = (state: TemplateRootState) =>
    state.api.isPointingToServer && state.api.isBaseMode;

  export const selectIsCustomerModule = (state: TemplateRootState) =>
    state.api.isPointingToServer &&
    state.api.isLoggedIn &&
    !state.api.isBaseMode;

export default apiSlice.reducer;