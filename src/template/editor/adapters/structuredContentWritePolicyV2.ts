/**
 * Temporary local acceptance policy.
 *
 * PieChart and BarChart persistence are approved for local testing.
 * This policy does not replace backend authorization.
 */

export interface StructuredWritePolicyParamsV2 {
  development: boolean;
  server: unknown;
  menuId: number;
  contentType: unknown;
  chartType: unknown;
}

export function canTestStructuredWriteV2({
  development,
  server,
  menuId,
  contentType,
  chartType,
}: StructuredWritePolicyParamsV2): boolean {
  if (
    development !== true ||
    (!Number.isSafeInteger(menuId) || menuId <= 0) ||
    contentType !== "SiteContentChart" ||
    (
      chartType !== "PieChart" &&
      chartType !== "BarChart" &&
      chartType !== "LineChart" &&
      chartType !== "TimeSeriesChart" &&
      chartType !== "ScatterPlot"
    ) ||
    typeof server !== "string"
  ) {
    return false;
  }

  return canTestStructuredWriteTargetV2({ development, server, menuId });
}

/** Local acceptance target; never replaces backend authorization. */
export function canTestStructuredWriteTargetV2({
  development,
  server,
  menuId,
}: Pick<
  StructuredWritePolicyParamsV2,
  "development" | "server" | "menuId"
>): boolean {
  if (
    development !== true ||
    !Number.isSafeInteger(menuId) ||
    menuId <= 0 ||
    typeof server !== "string"
  ) {
    return false;
  }

  try {
    const url = new URL(server);

    return (
      url.protocol === "http:" &&
      (
        url.hostname === "localhost" ||
        url.hostname === "127.0.0.1"
      ) &&
      url.port === "8080" &&
      url.username === "" &&
      url.password === "" &&
      (url.pathname === "/" || url.pathname === "") &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}
