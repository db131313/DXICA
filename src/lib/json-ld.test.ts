import { describe, expect, it } from "vitest";
import { jsonForScript } from "./json-ld";

describe("json ld", () => {
  it("keeps profile text from closing a script tag", () => {
    const encoded = jsonForScript({
      name: "Ada</script><script>alert(1)</script>",
      description: "bio & more",
    });
    expect(encoded).not.toContain("</script>");
    expect(encoded).not.toContain("<");
    expect(encoded).toContain("\\u003c/script\\u003e");
    expect(JSON.parse(encoded).name).toBe("Ada</script><script>alert(1)</script>");
  });
});
