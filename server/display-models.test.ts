import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import * as THREE from "three";
import { buildDisplayModel } from "../src/workspace/models/display-models.js";

test("physical model inserts have real 5 × 7 proportions and outward-facing, upright artwork", () => {
  for (const variant of ["single", "double", "triple"] as const) {
    const { model } = buildDisplayModel(variant);
    const surfaces: THREE.Mesh[] = [];
    model.traverse((object) => {
      if (object instanceof THREE.Mesh && object.userData.qrKind)
        surfaces.push(object);
    });
    assert.equal(
      surfaces.length,
      variant === "single" ? 1 : variant === "double" ? 2 : 3,
    );
    model.updateMatrixWorld(true);
    const normals = surfaces.map((surface) =>
      new THREE.Vector3(0, 0, 1).transformDirection(surface.matrixWorld),
    );
    if (variant === "double")
      assert.ok(
        normals[0].dot(normals[1]) < -0.999,
        "Menu and Wi-Fi face opposite customers",
      );
    if (variant === "triple")
      for (let index = 0; index < 3; index++)
        assert.ok(
          Math.abs(normals[index].dot(normals[(index + 1) % 3]) + 0.5) < 0.001,
          "Three sides are separated by 120 degrees",
        );
    for (const surface of surfaces) {
      surface.geometry.computeBoundingBox();
      const dimensions = surface.geometry.boundingBox!.getSize(
        new THREE.Vector3(),
      );
      assert.ok(
        Math.abs(dimensions.x / dimensions.y - 5 / 7) < 0.0001,
        "Artwork is not stretched into a narrow panel",
      );
      const position = surface.geometry.getAttribute("position"),
        uv = surface.geometry.getAttribute("uv");
      for (let index = 0; index < position.count; index++)
        if (position.getY(index) > 0)
          assert.equal(
            uv.getY(index),
            0,
            "The top of the model samples the top of the SVG",
          );
    }
  }
});

test("hand-turn stand keeps its foot fixed while all three QR faces revolve together", () => {
  const { model, rotor } = buildDisplayModel("triple");
  const foot = model.getObjectByName("fixed-foot")!;
  const menu = model.getObjectByName("qr-menu")!;
  const beforeFoot = foot.getWorldPosition(new THREE.Vector3());
  const beforeFace = menu.getWorldPosition(new THREE.Vector3());
  rotor.rotation.y = (Math.PI * 2) / 3;
  model.updateMatrixWorld(true);
  assert.deepEqual(foot.getWorldPosition(new THREE.Vector3()), beforeFoot);
  assert.ok(
    menu.getWorldPosition(new THREE.Vector3()).distanceTo(beforeFace) > 0.05,
  );
  assert.equal(model.getObjectByName("stationary-base")!.parent, model);
});

test("committed models are self-contained binary glTF with the expected QR surfaces", async () => {
  for (const variant of ["single", "double", "triple"] as const) {
    const data = await readFile(
      new URL(
        `../src/workspace/models/generated/${variant}.glb`,
        import.meta.url,
      ),
    );
    assert.equal(data.readUInt32LE(0), 0x46546c67);
    assert.equal(data.readUInt32LE(4), 2);
    assert.equal(data.readUInt32LE(8), data.length);
    assert.ok(
      data.length < 300 * 1024,
      "Each model fits the mobile asset budget",
    );
    const json = JSON.parse(
      data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
    ) as {
      nodes: { name?: string; extras?: { qrKind?: string } }[];
      buffers: { uri?: string }[];
    };
    const kinds = json.nodes.flatMap((node) =>
      node.extras?.qrKind ? [node.extras.qrKind] : [],
    );
    assert.deepEqual(
      kinds.sort(),
      (variant === "single"
        ? ["menu"]
        : variant === "double"
          ? ["menu", "wifi"]
          : ["menu", "wifi", "social"]
      ).sort(),
    );
    assert.ok(
      json.buffers.every((buffer) => !buffer.uri),
      "Models need no third-party asset requests",
    );
  }
});
