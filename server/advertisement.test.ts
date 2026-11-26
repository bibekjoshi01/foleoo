import assert from "node:assert/strict";
import { test } from "node:test";
import { advertisementSchema } from "../shared/menu.js";

const card = {
  enabled: true,
  headline: "Weekend breakfast",
  message: "Served until noon",
  image: "/uploads/00000000-0000-4000-8000-000000000001.webp",
  link: "https://example.org/breakfast",
};

test("legacy cards retain their saved shape", () => {
  assert.deepEqual(advertisementSchema.parse(card), card);
});

test("ad formats validate their required content and omit unused fields", () => {
  for (const placement of ["top", "middle", "bottom"]) {
    for (const link of ["", card.link]) {
      const ad = { ...card, placement, link };
      for (const format of ["feature", "card", "banner", "text"]) {
        const parsed = advertisementSchema.parse({ ...ad, format });
        assert.equal(parsed.placement, placement);
        assert.equal(parsed.link, link);
        assert.equal(parsed.image, format === "text" ? "" : card.image);
        assert.equal(parsed.message, format === "banner" ? "" : card.message);
        assert.equal(
          advertisementSchema.safeParse({ ...parsed, headline: "" }).success,
          format === "banner",
        );
        assert.equal(
          advertisementSchema.safeParse({ ...parsed, image: "" }).success,
          format === "text" || format === "card",
        );
      }
    }
  }
  for (const change of [
    { placement: "sidebar" },
    { format: "embed" },
    { link: "javascript:void(0)" },
  ]) {
    assert.equal(
      advertisementSchema.safeParse({ ...card, ...change }).success,
      false,
    );
  }
});
