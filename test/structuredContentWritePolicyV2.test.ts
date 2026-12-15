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
  ])("checks BarChart local acceptance: %j", override => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        chartType: "BarChart",
        ...override,
      }),
    ).toBe("menuId" in override && override.menuId === 10211);
  });

  it.each([
    "LineChart",
    "TimeSeriesChart",
    "ScatterPlot",
    "",
    null,
    undefined,
  ])("checks supported chart type %s", chartType => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        chartType,
      }),
    ).toBe(["LineChart", "TimeSeriesChart", "ScatterPlot"].includes(String(chartType)));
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
  ])("checks menu %s", menuId => {
    expect(
      canTestStructuredWriteV2({
        ...allowed,
        menuId,
      }),
    ).toBe(menuId === 10001 || menuId === 10211);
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

import {
  canTestStructuredWriteTargetV2 as imageTargetPolicy,
} from "@/template/editor/adapters/structuredContentWritePolicyV2";

describe("Image local acceptance target", () => {
  const target = {
    development: true,
    server: "http://localhost:8080",
    menuId: 10003,
  };

  test("allows the dedicated local test target", () => {
    expect(imageTargetPolicy(target)).toBe(true);
  });

  test("blocks production builds", () => {
    expect(imageTargetPolicy({
      ...target, development: false,
    })).toBe(false);
  });

  test.each([10001, 10003, 10004, 20000])(
    "allows valid menu %s",
    menuId => {
      expect(imageTargetPolicy({
        ...target, menuId,
      })).toBe(true);
    }
  );

  test.each([0, -1, 1.5, NaN, Infinity])(
    "rejects invalid menu %s",
    menuId => {
      expect(imageTargetPolicy({
        ...target, menuId,
      })).toBe(false);
    }
  );

  test("blocks remote servers", () => {
    expect(imageTargetPolicy({
      ...target, server: "https://example.com",
    })).toBe(false);
  });

  test("blocks other ports", () => {
    expect(imageTargetPolicy({
      ...target, server: "http://localhost:8081",
    })).toBe(false);
  });
});


describe("Unified local chart policy", () => {
  const target = {
    development: true,
    server: "http://localhost:8080",
    contentType: "SiteContentChart",
    chartType: "PieChart",
    menuId: 10001,
  };

  it.each([
    "PieChart",
    "BarChart",
    "LineChart",
    "TimeSeriesChart",
    "ScatterPlot",
  ])("allows %s in every valid local menu", chartType => {
    for (const menuId of [1, 10001, 10003, 10211, 20000]) {
      expect(canTestStructuredWriteV2({
        ...target, chartType, menuId,
      })).toBe(true);
    }
  });

  it.each([0, -1, 1.5, NaN, Infinity])(
    "rejects invalid menu ID %s",
    menuId => {
      expect(canTestStructuredWriteV2({
        ...target, menuId,
      })).toBe(false);
    },
  );

  it("preserves production and remote server restrictions", () => {
    expect(canTestStructuredWriteV2({
      ...target, development: false,
    })).toBe(false);

    expect(canTestStructuredWriteV2({
      ...target, server: "https://example.com",
    })).toBe(false);
  });

  it("rejects unknown chart types", () => {
    expect(canTestStructuredWriteV2({
      ...target, chartType: "UnknownChart",
    })).toBe(false);
  });
});
