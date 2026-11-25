import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ItemDetails, ItemPhoto } from "../src/guest/ItemDetails.js";
import { createTestMenu } from "../tests/fixtures/menu.js";

test("item details show full description, category, dietary label and offer pricing", () => {
  const item = {
    ...createTestMenu().items[0]!,
    description: "Fresh vegetables with sesame dressing. Contains nuts.",
    image: "/uploads/guest-item.webp",
    offer: true,
    offerPrice: 200,
  };
  const html = renderToStaticMarkup(
    createElement(ItemDetails, {
      item,
      currency: "NPR",
      category: "Food",
      onClose() {},
    }),
  );
  assert.match(html, /<dialog[^>]*aria-labelledby=/);
  assert.match(html, /aria-label="Close Item Details"/);
  assert.ok(html.includes(item.description));
  assert.match(html, />Food<\/p>/);
  assert.match(html, /Vegan/);
  assert.match(html, /Offer Price:/);
  assert.match(html, /Regular Price:/);
  assert.match(html, /20% Off/);
  assert.ok(html.includes(`src="${item.image}"`));
});

test("items without photos still have complete details without empty image placeholders", () => {
  const item = createTestMenu().items[1]!;
  assert.equal(renderToStaticMarkup(createElement(ItemPhoto, { item })), "");
  const html = renderToStaticMarkup(
    createElement(ItemDetails, { item, currency: "NPR", onClose() {} }),
  );
  assert.ok(html.includes(item.name));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<del>"));
  assert.ok(!html.includes("gm-item-details-description"));
  assert.match(html, /150/);
});
