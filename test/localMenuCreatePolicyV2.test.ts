import {
  isLocalMenuCreateEnabledV2,
} from "../src/template/editor/adapters/localMenuCreatePolicyV2";

describe("localMenuCreatePolicyV2", () => {
  it.each([
    "http://localhost:8080",
    "http://localhost:8080/",
    "http://127.0.0.1:8080",
  ])("allows the local development server %s", server => {
    expect(
      isLocalMenuCreateEnabledV2(server, true),
    ).toBe(true);
  });

  it.each([
    "",
    "http://localhost:8081",
    "https://localhost:8080",
    "http://localhost:8080/api",
    "http://localhost:8080?test=1",
    "http://localhost:8080/#test",
    "http://localhost.example.com:8080",
    "http://user@localhost:8080",
    "http://192.168.1.1:8080",
    "https://production.example.com",
  ])("rejects an unapproved server %s", server => {
    expect(
      isLocalMenuCreateEnabledV2(server, true),
    ).toBe(false);
  });

  it("rejects production builds on localhost", () => {
    expect(
      isLocalMenuCreateEnabledV2(
        "http://localhost:8080",
        false,
      ),
    ).toBe(false);
  });
});