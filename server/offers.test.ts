import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { menuItemSchema, menuSchema } from "../shared/menu.js";
import {
  getItemOffer,
  guestContent,
  visibleMenuItems,
} from "../src/menu-utils.js";
import { ItemPrice, OfferBadge } from "../src/ui/ItemPricing.js";
import { createTestMenu } from "../tests/fixtures/menu.js";

const item = createTestMenu().items[0]!;

test("old menu items still parse unchanged; active offers require a real reduction", () => {
  assert.deepEqual(menuItemSchema.parse(item), item);
  assert.equal(menuSchema.safeParse(createTestMenu()).success, true);
  for (const offerPrice of [
    undefined,
    -1,
    250,
    251,
    NaN,
    Infinity,
    100.001,
    10000001,
  ]) {
    assert.equal(
      menuItemSchema.safeParse({ ...item, offer: true, offerPrice }).success,
      false,
      `Reject invalid offer ${offerPrice}`,
    );
  }
  assert.equal(
    menuItemSchema.safeParse({ ...item, offer: true, offerPrice: 199.99 })
      .success,
    true,
  );
  assert.equal(
    menuItemSchema.safeParse({ ...item, offer: true, offerPrice: 0 }).success,
    true,
  );
  assert.equal(
    menuItemSchema.safeParse({ ...item, offer: "true", offerPrice: 100 })
      .success,
    false,
  );
});

test("turning an offer off preserves its configured price without advertising a discount", () => {
  const offer = { ...item, offer: true, offerPrice: 200 };
  assert.deepEqual(getItemOffer(offer), { price: 200, percentOff: 20 });
  offer.offer = false;
  assert.equal(menuItemSchema.parse(offer).offerPrice, 200);
  assert.equal(getItemOffer(offer), null);
  assert.equal(getItemOffer({ ...item, offerPrice: 200 }), null);
  assert.equal(getItemOffer({ price: 0, offer: true, offerPrice: 0 }), null);
  assert.equal(getItemOffer({ price: NaN, offer: true, offerPrice: 0 }), null);
  assert.equal(getItemOffer({ ...item, offer: true, offerPrice: 250 }), null);
});

test("discount chips use integer-cent calculations and never round a reduction up", () => {
  assert.equal(
    getItemOffer({ price: 0.3, offer: true, offerPrice: 0.24 })?.percentOff,
    20,
  );
  assert.equal(
    getItemOffer({ price: 3, offer: true, offerPrice: 2 })?.percentOff,
    33,
  );
  assert.equal(
    getItemOffer({ price: 1000, offer: true, offerPrice: 999.99 })?.percentOff,
    0,
  );
  assert.equal(
    getItemOffer({ ...item, offer: true, offerPrice: 0 })?.percentOff,
    100,
  );
});

test("guest pricing renders the actual offer, accessible original price and discount chip", () => {
  const discounted = { ...item, price: 250, offer: true, offerPrice: 200 };
  const price = renderToStaticMarkup(
    createElement(ItemPrice, { item: discounted, currency: "NPR" }),
  );
  const badge = renderToStaticMarkup(
    createElement(OfferBadge, { item: discounted }),
  );
  assert.match(price, /Offer Price: /);
  assert.match(price, /200/);
  assert.match(
    price,
    /<del><span class="sr-only">Regular Price: <\/span>[^<]*250<\/del>/,
  );
  assert.match(badge, /Offer/);
  assert.match(badge, /20% Off/);
  const regular = renderToStaticMarkup(
    createElement(ItemPrice, {
      item: { ...discounted, offer: false },
      currency: "NPR",
    }),
  );
  assert.ok(!regular.includes("<del>"));
  assert.ok(!regular.includes("200"));
  assert.match(regular, /250/);
  assert.equal(
    renderToStaticMarkup(
      createElement(OfferBadge, { item: { ...discounted, offer: false } }),
    ),
    "",
  );
  const free = renderToStaticMarkup(
    createElement(ItemPrice, {
      item: { ...discounted, offerPrice: 0 },
      currency: "USD",
    }),
  );
  assert.match(free, /\$0/);
});

test("offers participate in publishing changes and search while sold-out offers stay hidden", () => {
  const menu = createTestMenu();
  const before = guestContent(menu);
  menu.items[0] = { ...menu.items[0], offer: true, offerPrice: 200 };
  menu.items[3] = { ...menu.items[3], offer: true, offerPrice: 50 };
  assert.notEqual(guestContent(menu), before);
  assert.deepEqual(
    visibleMenuItems(menu, "offer").map((dish) => dish.id),
    [item.id],
  );
  menu.items[0].offer = false;
  assert.equal(visibleMenuItems(menu, "offer").length, 0);
});
