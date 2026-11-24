import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import jsQRModule from "jsqr";
const jsQR = jsQRModule as unknown as typeof import("jsqr").default;
import type { QrDesign } from "../shared/menu.js";
import { createTestMenu } from "../tests/fixtures/menu.js";
import { qrSchema } from "../shared/menu.js";
import { qrTemplates } from "../shared/qr-templates.js";

const testMenu = createTestMenu();
import { makePrintSvg, menuUrl } from "../src/qr.js";

const menu = structuredClone(testMenu);
menu.qr.baseUrl = "https://menu.example.com";

for (const { id: template } of qrTemplates) {
  test(`${template} printable QR scans to the permanent guest URL`, async () => {
    assert.equal(qrSchema.parse({ ...menu.qr, template }).template, template);
    const svg = await makePrintSvg(menu, { ...menu.qr, template });
    const { data, info } = await sharp(Buffer.from(svg))
      .resize(800, 1120)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
    assert.ok(decoded, "QR must be decodable within the complete printed card");
    assert.equal(decoded.data, "https://menu.example.com/m/test-venue");
  });
}

test("menu edits and venue renaming keep the QR destination unchanged", () => {
  const changed = structuredClone(menu);
  changed.restaurant.name = "A completely new name";
  changed.items[0].price = 999;
  changed.items[0].available = false;
  assert.equal(menuUrl(changed), menuUrl(menu));
});

test("all selectable print colors remain scannable", async () => {
  for (const { id: template } of qrTemplates) {
    for (const color of [
      "#243e37",
      "#243c55",
      "#994e3d",
      "#3f3458",
      "#252525",
    ]) {
      const svg = await makePrintSvg(menu, {
        ...menu.qr,
        template,
        color,
      });
      const { data, info } = await sharp(Buffer.from(svg))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const decoded = jsQR(
        new Uint8ClampedArray(data),
        info.width,
        info.height,
      );
      assert.equal(
        decoded?.data,
        menuUrl(menu),
        `${template} in ${color} must scan at native card size`,
      );
    }
  }
});

test("text in downloaded SVG is escaped safely", async () => {
  const special = structuredClone(menu);
  special.restaurant.name = '<script>alert("test")</script>';
  const svg = await makePrintSvg(special, {
    ...menu.qr,
    heading: "Tea & toast <3",
    subtitle: '"Hello" & welcome',
  });
  assert.ok(!svg.includes("<script>"));
  assert.ok(svg.includes("Tea &amp; toast &lt;3"));
  assert.ok(svg.includes("&quot;Hello&quot; &amp; welcome"));
});
