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
    menuId !== 10003 ||
    contentType !== "SiteContentChart" ||
    (
      chartType !== "PieChart" &&
      chartType !== "BarChart"
    ) ||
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