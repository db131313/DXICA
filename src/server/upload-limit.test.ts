import { describe, expect, it } from "vitest";
import { LIMITS } from "@/config/limits";
import { uploadBodyExceedsLimit, uploadExceedsLimit } from "./upload-limit";

describe("upload size", () => {
  it("allows a normal image or font and rejects a larger file", () => {
    expect(uploadExceedsLimit(200_000)).toBe(false);
    expect(uploadExceedsLimit(LIMITS.uploadMaxBytes)).toBe(false);
    expect(uploadExceedsLimit(LIMITS.uploadMaxBytes + 1)).toBe(true);
  });

  it("rejects an oversized request before the file is stored", () => {
    expect(uploadBodyExceedsLimit(String(LIMITS.uploadMaxBytes + 300_000))).toBe(true);
    expect(uploadBodyExceedsLimit("1200")).toBe(false);
  });
});
