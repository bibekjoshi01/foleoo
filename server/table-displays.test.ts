import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import jsQRModule from "jsqr";
import { createTestMenu } from "../tests/fixtures/menu.js";
import { makeTableDisplayArtwork } from "../src/workspace/table-display-artwork.js";
import { wifiPayload } from "../src/qr.js";

const jsQR = jsQRModule as unknown as typeof import("jsqr").default;

function configuredMenu() {
  const menu = createTestMenu();
  menu.qr.baseUrl = "https://menu.example.com";
  menu.restaurant.wifi = "Cafe Guest";
  menu.restaurant.wifiPassword = "guest;password";
  menu.wifiQr = {
    ...menu.qr,
    template: "bold",
    heading: "Connect to Wi-Fi",
    subtitle: "Guest Access",
  };
  menu.socialQr = {
    platform: "instagram",
    links: {
      instagram: "https://instagram.com/cafe",
      facebook: "",
      tiktok: "",
      youtube: "",
      whatsapp: "",
      website: "",
    },
    design: {
      ...menu.qr,
      template: "orbit",
      heading: "Follow Our Cafe",
      subtitle: "",
    },
  };
  return menu;
}

test("table display faces scan to distinct saved menu, Wi-Fi and social destinations", async () => {
  const menu = configuredMenu();
  const before = structuredClone(menu);
  const faces = await makeTableDisplayArtwork(menu);
  const destinations = {
    menu: `https://menu.example.com/m/${menu.id}`,
    wifi: wifiPayload(menu.restaurant),
    social: `https://menu.example.com/s/${menu.id}`,
  };
  for (const kind of ["menu", "wifi", "social"] as const) {
    assert.ok(faces[kind].svg);
    const { data, info } = await sharp(Buffer.from(faces[kind].svg!))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    assert.equal(
      jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data,
      destinations[kind],
    );
  }
  assert.ok(
    faces.wifi.svg!.includes("Connect to Wi-Fi"),
    "Use the saved Wi-Fi artwork",
  );
  assert.ok(
    faces.social.svg!.includes("Follow Our Cafe"),
    "Use the saved social artwork",
  );
  assert.deepEqual(menu, before);
});

test("missing Wi-Fi and social details leave honest placeholders rather than duplicate menu codes", async () => {
  const menu = configuredMenu();
  menu.restaurant.wifi = "";
  delete menu.wifiQr;
  delete menu.socialQr;
  const faces = await makeTableDisplayArtwork(menu);
  assert.ok(faces.menu.svg);
  assert.equal(faces.wifi.svg, undefined);
  assert.equal(faces.social.svg, undefined);
  assert.match(faces.wifi.unavailable!, /Wi-Fi details/);
  assert.match(faces.social.unavailable!, /social link/);
});

test("an unavailable selected legacy social link is not printed and incomplete Wi-Fi designs still work", async () => {
  const menu = configuredMenu();
  delete menu.wifiQr;
  menu.socialQr!.platform = "facebook";
  const faces = await makeTableDisplayArtwork(menu);
  assert.ok(faces.wifi.svg);
  assert.ok(faces.wifi.svg.includes('data-icon="wifi"'));
  assert.equal(faces.social.label, "Social Media");
  assert.equal(
    faces.social.svg,
    undefined,
    "Do not silently print the Instagram destination when Facebook is selected",
  );
  assert.ok(faces.menu.svg);
});

test("location assignment changes only the menu face of a physical display", async () => {
  const menu = configuredMenu();
  const location = {
    id: "93cdc03b-699b-42d5-a1eb-07a97ab877e3",
    name: "Garden",
  };
  const general = await makeTableDisplayArtwork(menu);
  const assigned = await makeTableDisplayArtwork(menu, location);
  assert.deepEqual(general.social, assigned.social);
  assert.deepEqual(general.wifi, assigned.wifi);
  const { data, info } = await sharp(Buffer.from(assigned.menu.svg!))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(
    jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data,
    `https://menu.example.com/m/${menu.id}?location=${location.id}`,
  );
});
