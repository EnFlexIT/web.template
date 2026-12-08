import {
  canTestStructuredWriteV2,
  type StructuredWritePolicyParamsV2,
} from "../src/template/editor/adapters/structuredContentWritePolicyV2";

const allowed: StructuredWritePolicyParamsV2 = {
  development: true,
  server: "http://localhost:8080",
  menuId: 10003,
  contentType: "SiteContentChart",
  chartType: "PieChart",
};

describe("Structured content local write policy V2", () => {
  it("allows local PieChart acceptance", () => {
    expect(
      canTestStructuredWriteV2(allowed),
    ).toBe(true);
  });

  it("allows the local IPv4 loopback address", () => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        server: "http://127.0.0.1:8080",
      }),
    ).toBe(true);
  });

  it("rejects production builds", () => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        development: false,
      }),
    ).toBe(false);
  });

  it("allows local BarChart acceptance", () => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        chartType: "BarChart",
      }),
    ).toBe(true);
  });

  it.each([
    { development: false },
    { server: "https://example.com" },
    { menuId: 10211 },
  ])("rejects BarChart outside local acceptance: %j", override => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        chartType: "BarChart",
        ...override,
      }),
    ).toBe(false);
  });

  it.each([
    "LineChart",
    "TimeSeriesChart",
    "ScatterPlot",
    "",
    null,
    undefined,
  ])("rejects unsupported chart type %s", chartType => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        chartType,
      }),
    ).toBe(false);
  });

  it.each([
    "SiteContentTableWithValues",
    "SiteContentTableWithReference",
    "SiteContentImage",
    "SiteContentProperties",
    "SiteContentText",
  ])("rejects content type %s", contentType => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        contentType,
      }),
    ).toBe(false);
  });

  it.each([
    10001,
    10211,
    0,
    -1,
    NaN,
  ])("rejects menu %s", menuId => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        menuId,
      }),
    ).toBe(false);
  });

  it.each([
    "https://example.com",
    "http://192.168.1.10:8080",
    "http://localhost.example.com:8080",
    "http://localhost:8081",
    "http://localhost:8080@remote.example.com",
    "http://user:password@localhost:8080",
    "http://localhost:8080?target=remote",
    "",
    "invalid",
    null,
    undefined,
  ])("rejects server %s", server => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        server,
      }),
    ).toBe(false);
  });
});