import { describe, expect, it } from "vitest";
import { placementForScore, scoreIdentity } from "./identity";

const profile = {
  name: "Ada Lovelace",
  handles: ["adalovelace"],
  sites: ["ada.example"],
  whatYouDo: "mathematician writer",
  keywords: "Ada Lovelace",
};

describe("scoreIdentity", () => {
  it("scores owned handles as 1", () => {
    expect(scoreIdentity({ title: "hello", fromOwnedHandle: true }, profile)).toBe(1);
  });

  it("keeps a name-only match at or below 0.6", () => {
    const score = scoreIdentity(
      { title: "Ada Lovelace wins a baking prize", text: "A different Ada Lovelace", fromOwnedHandle: false },
      profile,
    );
    expect(score).toBeLessThanOrEqual(0.6);
    expect(placementForScore(score)).not.toBe("page");
  });

  it("does not treat the person's own name as what-you-do overlap", () => {
    const score = scoreIdentity(
      { title: "Northwind Studio wins a local gardening prize", text: "A different person named Northwind Studio", fromOwnedHandle: false },
      { name: "Northwind Studio", handles: [], sites: [], whatYouDo: "", keywords: "Northwind Studio" },
    );
    expect(score).toBeLessThanOrEqual(0.6);
    expect(placementForScore(score)).not.toBe("page");
  });

  it("does not treat the name as a handle mention", () => {
    const score = scoreIdentity(
      { title: "Northwind Studio wins a local gardening prize", text: "A different person named Northwind Studio", fromOwnedHandle: false },
      { name: "Northwind Studio", handles: ["northwind"], sites: ["https://github.com/northwind"], whatYouDo: "", keywords: "Northwind Studio" },
    );
    expect(score).toBeLessThanOrEqual(0.6);
    expect(placementForScore(score)).not.toBe("page");
  });

  it("promotes a mention that links the person's site", () => {
    const score = scoreIdentity(
      {
        title: "Ada Lovelace on analytical engines",
        text: "Read more at ada.example",
        url: "https://news.example/ada",
        fromOwnedHandle: false,
      },
      profile,
    );
    expect(score).toBeGreaterThanOrEqual(0.75);
  });
});
