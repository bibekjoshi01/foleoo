import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contrastText,
  formatPrice,
  guestContent,
  guestMenuSections,
  normalizeSearch,
  menuSnapshot,
  visibleMenuItems,
} from "../src/menu-utils.js";
import { emptyMenu, menuSchema } from "../shared/menu.js";
import { socialUrlError } from "../shared/social.js";
import { createTestMenu } from "../tests/fixtures/menu.js";

const testMenu = createTestMenu();

test("guest search ignores accents, casing, and incidental whitespace", () => {
  assert.equal(normalizeSearch("  Café   LATTE  "), "cafe latte");
  assert.equal(visibleMenuItems(testMenu, "cafe latte")[0]?.id, "latte");
  assert.equal(visibleMenuItems(testMenu, "VEGAN").length, 2);
});
test("guest results never include sold-out dishes and never change the underlying menu", () => {
  const before = JSON.stringify(testMenu);
  assert.equal(visibleMenuItems(testMenu).length, 3);
  assert.ok(
    !visibleMenuItems(testMenu).some((item) => item.id === "unavailable"),
  );
  assert.equal(visibleMenuItems(testMenu, "no-matching-item").length, 0);
  assert.equal(JSON.stringify(testMenu), before);
});
test("guest offers lead all categories without duplicates or changing saved order", () => {
  const menu = createTestMenu();
  menu.items[1] = { ...menu.items[1]!, offer: true, offerPrice: 100 };
  menu.items[2] = { ...menu.items[2]!, offer: true, offerPrice: 150 };
  menu.items[3] = { ...menu.items[3]!, offer: true, offerPrice: 50 };
  const before = JSON.stringify(menu);
  const sections = guestMenuSections(menu, visibleMenuItems(menu));
  assert.deepEqual(
    sections.map((section) => section.name),
    ["Offers", "Food"],
  );
  assert.deepEqual(
    sections[0]!.items.map((item) => item.id),
    ["latte", "vegan"],
  );
  assert.deepEqual(
    sections.flatMap((section) => section.items.map((item) => item.id)),
    ["latte", "vegan", "item"],
  );
  assert.equal(JSON.stringify(menu), before);
  assert.deepEqual(
    guestMenuSections(menu, visibleMenuItems(menu, "latte"))[0]!.items.map(
      (item) => item.id,
    ),
    ["latte"],
  );
  assert.deepEqual(
    guestMenuSections(menu, visibleMenuItems(menu, "missing")),
    [],
  );
});
test("category browsing puts active offers first and preserves remaining item order", () => {
  const menu = createTestMenu();
  menu.items[2] = { ...menu.items[2]!, offer: true, offerPrice: 150 };
  const matches = visibleMenuItems(menu);
  const sections = guestMenuSections(menu, matches, "food");
  assert.deepEqual(
    sections.map((section) => section.name),
    ["Food"],
  );
  assert.deepEqual(
    sections[0]!.items.map((item) => item.id),
    ["vegan", "item"],
  );
  assert.deepEqual(
    matches.map((item) => item.id),
    ["item", "latte", "vegan"],
  );
  menu.items[2]!.offer = false;
  assert.deepEqual(
    guestMenuSections(menu, matches, "food")[0]!.items.map((item) => item.id),
    ["item", "vegan"],
  );
  assert.equal(
    guestMenuSections(menu, matches).some((section) => section.id === "offers"),
    false,
  );
  assert.deepEqual(guestMenuSections(menu, matches, "removed-category"), []);
});
test("QR artwork changes do not mark customer content as unpublished", () => {
  const menu = structuredClone(testMenu);
  menu.qr.template = "arch";
  menu.qr.heading = "A different heading";
  assert.equal(guestContent(menu), guestContent(testMenu));
  menu.items[0]!.price = 100;
  assert.notEqual(guestContent(menu), guestContent(testMenu));
});
test("saved menu comparison ignores server field ordering but preserves item and category ordering", () => {
  const menu = structuredClone(testMenu);
  const { price, ...first } = menu.items[0]!;
  menu.items[0] = { price, ...first };
  const saved = menuSchema.parse(menu);
  assert.equal(menuSnapshot(menu), menuSnapshot(saved));
  assert.equal(guestContent(menu), guestContent(saved));
  saved.categories.reverse();
  assert.notEqual(menuSnapshot(menu), menuSnapshot(saved));
  saved.categories.reverse();
  saved.items.reverse();
  assert.notEqual(menuSnapshot(menu), menuSnapshot(saved));
});
test("price formatting retains zero and decimal prices without overflowing digits", () => {
  assert.match(formatPrice(0, "NPR"), /0/);
  assert.match(formatPrice(99.5, "USD"), /99\.5/);
  assert.match(formatPrice(9999999.99, "NPR"), /9,999,999\.99/);
});
test("category foregrounds maintain WCAG AA contrast on light and dark custom colours", () => {
  const luminance = (hex: string) => {
    const channels = hex
      .slice(1)
      .match(/.{2}/g)!
      .map((value) => {
        const n = parseInt(value, 16) / 255;
        return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
      });
    return (
      channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722
    );
  };
  for (const background of [
    "#ffffff",
    "#000000",
    "#284f46",
    "#ffff00",
    "#00ffff",
    "#ff00ff",
    "#777777",
    "#999999",
  ]) {
    const foreground = contrastText(background);
    const a = luminance(background),
      b = luminance(foreground);
    assert.ok(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5,
      `${foreground} on ${background}`,
    );
  }
});
test("new venues use neutral, editable content instead of invented marketing copy", () => {
  const menu = emptyMenu(
    "test-venue",
    "Test restaurant",
    "NPR",
    "https://menu.example.com",
  );
  assert.equal(menu.restaurant.tagline, "");
  assert.equal(menu.restaurant.description, "");
  assert.equal(menu.restaurant.contactNumber, "");
  assert.equal(menu.restaurant.website, "");
  assert.equal(menu.items.length, 0);
  assert.equal(menu.qr.heading, "View Our Menu");
});

test("venue contact details are optional and website links must be safe HTTPS URLs", () => {
  const olderMenu = structuredClone(testMenu);
  delete (olderMenu.restaurant as Partial<typeof olderMenu.restaurant>)
    .contactNumber;
  delete (olderMenu.restaurant as Partial<typeof olderMenu.restaurant>).website;
  const parsedOlderMenu = menuSchema.parse(olderMenu);
  assert.equal(parsedOlderMenu.restaurant.contactNumber, "");
  assert.equal(parsedOlderMenu.restaurant.website, "");

  const menu = structuredClone(testMenu);
  menu.restaurant.contactNumber = "+977 (1) 555-0123";
  menu.restaurant.website = "https://example.com/cafe";
  assert.equal(menuSchema.safeParse(menu).success, true);
  menu.restaurant.website = "javascript:alert(1)";
  assert.equal(menuSchema.safeParse(menu).success, false);
});

test("existing venues remain valid and QR settings stay separate from guest content", () => {
  const legacy = menuSchema.parse(testMenu);
  assert.equal(legacy.wifiQr, undefined);
  assert.equal(legacy.socialQr, undefined);
  const changed = structuredClone(legacy);
  changed.wifiQr = { ...changed.qr, template: "split", heading: "Guest Wi-Fi" };
  changed.socialQr = {
    platform: "instagram",
    links: {
      instagram: "https://www.instagram.com/venue",
      facebook: "",
      tiktok: "",
      youtube: "",
      whatsapp: "",
      website: "",
    },
    design: { ...changed.qr, heading: "Follow Us" },
  };
  assert.equal(menuSchema.safeParse(changed).success, true);
  assert.equal(guestContent(changed), guestContent(legacy));
  changed.socialQr.links.facebook = "javascript:alert(1)";
  assert.equal(menuSchema.safeParse(changed).success, false);
});

test("social QR destinations require HTTPS and never embed login credentials", () => {
  for (const invalid of [
    "",
    "instagram.com/venue",
    "javascript:alert(1)",
    "data:text/html,hello",
    "http://example.com",
    "https://owner:secret@example.com",
  ])
    assert.ok(socialUrlError(invalid), invalid);
  for (const valid of [
    "https://www.instagram.com/venue",
    "https://wa.me/9779800000000",
    "https://example.com/menu?source=qr#follow",
  ])
    assert.equal(socialUrlError(valid), "");
});
