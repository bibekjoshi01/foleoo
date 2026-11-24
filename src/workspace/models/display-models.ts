import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type DisplayVariant = "single" | "double" | "triple";

// Geometry is authored in millimetres, exported in metres. Reference products
// and measured-versus-estimated dimensions are documented in docs/table-displays.md.
export function buildDisplayModel(variant: DisplayVariant) {
  const model = new THREE.Group();
  model.name = `foleoo-${variant}`;
  model.scale.setScalar(0.001);
  const rotor = new THREE.Group();
  rotor.name = "display-rotor";
  model.add(rotor);
  const acrylic = new THREE.MeshPhysicalMaterial({
    name: "clear-acrylic",
    color: "#f6ffff",
    roughness: 0.065,
    transmission: 0.94,
    thickness: 2,
    ior: 1.49,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.055,
  });
  const edgeMaterial = new THREE.MeshPhysicalMaterial({
    name: "polished-acrylic-edge",
    color: "#c9dedb",
    roughness: 0.15,
    transmission: 0.65,
    thickness: 2,
    ior: 1.49,
    clearcoat: 1,
  });
  const paper = new THREE.MeshStandardMaterial({
    name: "paper",
    color: "#fffdf7",
    roughness: 0.85,
  });
  const boxes = new Map<string, THREE.BufferGeometry>();
  const paperGeometry = new THREE.BoxGeometry(127, 177.8, 0.22);
  const printGeometry = new THREE.PlaneGeometry(127, 177.8);
  const uv = printGeometry.getAttribute("uv");
  // glTF textures use a top-left origin; keep dynamic SVG inserts upright.
  for (let index = 0; index < uv.count; index++)
    uv.setY(index, 1 - uv.getY(index));
  function solid(
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = material !== acrylic && material !== edgeMaterial;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function box(w: number, h: number, d: number, radius = 0.45) {
    const key = `${w}/${h}/${d}/${radius}`;
    if (!boxes.has(key))
      boxes.set(
        key,
        new RoundedBoxGeometry(
          w,
          h,
          d,
          2,
          Math.min(radius, Math.min(w, h, d) / 3),
        ),
      );
    return boxes.get(key)!;
  }
  function insert(
    parent: THREE.Group,
    front: "menu" | "wifi" | "social",
    back?: "wifi",
  ) {
    solid("paper-insert", paperGeometry, paper, parent);
    for (const [kind, angle] of [
      [front, 0],
      [back, Math.PI],
    ] as const) {
      if (!kind) continue;
      const surface = solid(
        `qr-${kind}`,
        printGeometry,
        paper.clone(),
        parent,
        0,
        0,
        angle ? -2.43 : 2.43,
      );
      surface.rotation.y = angle;
      surface.userData.qrKind = kind;
      surface.castShadow = false;
    }
    solid("acrylic-front", box(132, 183, 2), acrylic, parent, 0, 0, 1.4);
    solid("acrylic-back", box(132, 183, 2), acrylic, parent, 0, 0, -1.4);
    // Thin polished edges and the folded pocket distinguish acrylic from paper.
    for (const x of [-65.8, 65.8])
      solid(
        "pocket-edge",
        box(0.65, 182.5, 4.8, 0.15),
        edgeMaterial,
        parent,
        x,
      );
    solid(
      "folded-pocket-rim",
      box(131.7, 1.1, 4.8, 0.35),
      edgeMaterial,
      parent,
      0,
      91.1,
    );
  }
  if (variant === "single") {
    const holder = new THREE.Group();
    holder.position.set(0, 3, 20);
    holder.rotation.x = THREE.MathUtils.degToRad(-12);
    rotor.add(holder);
    const pocket = new THREE.Group();
    pocket.position.y = 91.5;
    holder.add(pocket);
    insert(pocket, "menu");
    solid("bent-acrylic-foot", box(132, 2, 48, 0.5), acrylic, rotor, 0, 1, -3);
    solid("bottom-bend", box(132, 3, 5, 0.75), edgeMaterial, rotor, 0, 2.2, 20);
  } else if (variant === "double") {
    const wood = new THREE.MeshStandardMaterial({
      name: "beech-wood",
      color: "#d7b283",
      roughness: 0.52,
    });
    // A continuous extruded base includes the real recessed vertical slot and
    // a spare slanted groove visible on the reference product.
    const section = new THREE.Shape();
    section.moveTo(-28, 0);
    section.lineTo(28, 0);
    section.lineTo(28, 18);
    section.lineTo(3, 18);
    section.lineTo(3, 5);
    section.lineTo(-3, 5);
    section.lineTo(-3, 18);
    section.lineTo(-17, 18);
    section.lineTo(-14, 7);
    section.lineTo(-18, 7);
    section.lineTo(-21, 18);
    section.lineTo(-28, 18);
    section.closePath();
    const base = solid(
      "slotted-beech-base",
      new THREE.ExtrudeGeometry(section, {
        depth: 143,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.6,
        bevelThickness: 0.6,
      }),
      wood,
      rotor,
      -71.5,
      0.8,
    );
    base.rotation.y = Math.PI / 2;
    const pocket = new THREE.Group();
    pocket.position.y = 96.5;
    rotor.add(pocket);
    insert(pocket, "menu", "wifi");
    const rubber = new THREE.MeshStandardMaterial({
      name: "rubber",
      color: "#30332e",
      roughness: 0.98,
    });
    for (const x of [-55, 55])
      for (const z of [-19, 19])
        solid(
          "non-slip-foot",
          new THREE.CylinderGeometry(4, 4, 1.2, 20),
          rubber,
          rotor,
          x,
          0.6,
          z,
        );
  } else {
    const black = new THREE.MeshStandardMaterial({
      name: "moulded-black-base",
      color: "#191b1d",
      roughness: 0.43,
      metalness: 0.08,
    });
    const bearing = new THREE.MeshStandardMaterial({
      name: "swivel-bearing",
      color: "#6d7375",
      roughness: 0.32,
      metalness: 0.8,
    });
    const fixed = new THREE.Group();
    fixed.name = "stationary-base";
    model.add(fixed);
    solid(
      "fixed-foot",
      new THREE.CylinderGeometry(55.5, 57, 6, 96),
      black,
      fixed,
      0,
      3,
    );
    solid(
      "bearing-ring",
      new THREE.CylinderGeometry(40, 40, 1.8, 80),
      bearing,
      fixed,
      0,
      6.9,
    );
    solid(
      "revolving-platter",
      new THREE.CylinderGeometry(54, 55.5, 5, 96),
      black,
      rotor,
      0,
      10.5,
    );
    solid(
      "platter-lip",
      new THREE.TorusGeometry(54, 0.65, 8, 96),
      black,
      rotor,
      0,
      13,
    ).rotation.x = Math.PI / 2;
    const floor = solid(
      "clear-triangular-tray",
      new THREE.CylinderGeometry(77, 77, 2.4, 3),
      acrylic,
      rotor,
      0,
      15.1,
    );
    floor.rotation.y = Math.PI;
    const radius = 132 / (2 * Math.sqrt(3));
    for (const [index, kind] of (
      ["menu", "wifi", "social"] as const
    ).entries()) {
      const mount = new THREE.Group();
      mount.rotation.y = (index * 2 * Math.PI) / 3;
      rotor.add(mount);
      const pocket = new THREE.Group();
      pocket.position.set(0, 107.8, radius);
      mount.add(pocket);
      insert(pocket, kind);
      solid(
        "pocket-bottom-clip",
        box(18, 5, 6.4, 0.7),
        acrylic,
        mount,
        0,
        18,
        radius + 1,
      );
    }
  }
  return { model, rotor };
}
