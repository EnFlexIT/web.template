import {
  resolveProductionBrowserOrigin,
} from "../src/core/server/productionBrowserOrigin";

describe("Production browser origin", () => {
  it.each([
    "http://localhost:8080",
    "http://localhost:9090",
    "http://localhost:8081",
    "http://127.0.0.1:8080",
    "http://192.168.1.50:8080",
    "http://[::1]:8080",
    "https://awb.example.com",
    "https://awb.example.com:8443",
  ])("uses the deployed origin %s", origin => {
    expect(
      resolveProductionBrowserOrigin(
        false,
        true,
        origin,
      ),
    ).toBe(origin);
  });

  it("normalizes the URL to its origin", () => {
    expect(
      resolveProductionBrowserOrigin(
        false,
        true,
        "http://localhost:8080/login",
      ),
    ).toBe("http://localhost:8080");
  });

  it("does not override Expo development settings", () => {
    expect(
      resolveProductionBrowserOrigin(
        true,
        true,
        "http://localhost:8081",
      ),
    ).toBeNull();
  });

  it("does not override native app settings", () => {
    expect(
      resolveProductionBrowserOrigin(
        false,
        false,
        "http://localhost:8080",
      ),
    ).toBeNull();
  });

  it.each([
    null,
    "",
    " ",
    "null",
    "invalid-url",
    "file:///index.html",
    "ftp://example.com",
    "javascript:alert(1)",
    "http://user:password@example.com",
  ])("rejects invalid origin %s", origin => {
    expect(
      resolveProductionBrowserOrigin(
        false,
        true,
        origin,
      ),
    ).toBeNull();
  });
});
