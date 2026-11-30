import { Platform } from "react-native";

/**
 * Resolves the hosting origin for a deployed web application.
 *
 * Production deployments can run on localhost, private IPs,
 * custom ports or public HTTPS domains.
 */
export function resolveProductionBrowserOrigin(
  isDevelopment: boolean = __DEV__,
  isWeb: boolean = Platform.OS === "web",
  origin: string | null =
    typeof window !== "undefined"
      ? window.location?.origin ?? null
      : null,
): string | null {
  if (
    isDevelopment ||
    !isWeb ||
    typeof origin !== "string" ||
    !origin.trim()
  ) {
    return null;
  }

  try {
    const url = new URL(origin);

    if (
      url.protocol !== "http:" &&
      url.protocol !== "https:"
    ) {
      return null;
    }

    if (url.username || url.password) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}
