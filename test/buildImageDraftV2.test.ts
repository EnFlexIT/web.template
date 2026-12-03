import {
  buildImageDraftV2,
  detectImageDraftMimeType,
  MAX_IMAGE_DRAFT_BYTES,
  type ImageDraft,
} from "../src/template/editor/adapters/buildImageDraftV2";

const png: ImageDraft = {
  name: "test.png",
  mimeType: "image/png",
  size: 8,
  dataInB64: "iVBORw0KGgo=",
};

describe("Image draft V2", () => {
  it.each([
    ["iVBORw0KGgo=", "image/png"],
    ["/9j/", "image/jpeg"],
    ["R0lGODdh", "image/gif"],
    ["R0lGODlh", "image/gif"],
    ["UklGRgAAAABXRUJQ", "image/webp"],
  ])("detects image signature %s", (data, type) => {
    expect(
      detectImageDraftMimeType(data),
    ).toBe(type);
  });

  it("builds a local image preview model", () => {
    const content = buildImageDraftV2(png);

    expect(content).toEqual({
      abstractSiteContentType: "SiteContentImage",
      mimeType: "image/png",
      dataInB64: png.dataInB64,
    });
  });

  it("rejects mismatched image MIME types", () => {
    expect(buildImageDraftV2({
      ...png,
      mimeType: "image/jpeg",
    })).toBeNull();
  });

  it("rejects unsupported image signatures", () => {
    expect(buildImageDraftV2({
      name: "test.png",
      mimeType: "image/png",
      size: 3,
      dataInB64: "YWJj",
    })).toBeNull();
  });

  it("rejects inconsistent byte counts", () => {
    expect(buildImageDraftV2({
      ...png,
      size: 7,
    })).toBeNull();
  });

  it("rejects excessive file sizes", () => {
    expect(buildImageDraftV2({
      ...png,
      size: MAX_IMAGE_DRAFT_BYTES + 1,
    })).toBeNull();
  });

  it("rejects empty images", () => {
    expect(buildImageDraftV2({
      ...png,
      size: 0,
      dataInB64: "",
    })).toBeNull();
  });

  it("rejects malformed base64", () => {
    expect(buildImageDraftV2({
      ...png,
      dataInB64: "????",
    })).toBeNull();
  });

  it("rejects unsupported SVG", () => {
    expect(buildImageDraftV2({
      ...png,
      mimeType: "image/svg+xml",
    })).toBeNull();
  });

  it("does not construct persistent backend IDs", () => {
    const content = buildImageDraftV2(png);

    expect(content).not.toHaveProperty("uniqueContentId");
    expect(content).not.toHaveProperty("menuId");
  });

  it("does not modify the source draft", () => {
    const original = JSON.stringify(png);

    buildImageDraftV2(png);

    expect(JSON.stringify(png)).toBe(original);
  });
});