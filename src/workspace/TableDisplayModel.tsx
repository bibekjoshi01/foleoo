import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import singleModel from "./models/generated/single.glb?url";
import doubleModel from "./models/generated/double.glb?url";
import tripleModel from "./models/generated/triple.glb?url";
import type { DisplayVariant } from "./models/display-models.js";
import type {
  DisplayFaceArtwork,
  DisplayFaceKind,
} from "./table-display-artwork.js";

const modelUrls = {
  single: singleModel,
  double: doubleModel,
  triple: tripleModel,
};

function xml(value: string) {
  return value.replace(
    /[<>&"']/g,
    (char) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[char]!,
  );
}
function faceSource(face: DisplayFaceArtwork) {
  const svg =
    face.svg ??
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560" viewBox="0 0 400 560"><rect width="400" height="560" fill="#f5f3eb"/><g text-anchor="middle" font-family="Arial,sans-serif" fill="#365d4c"><text x="200" y="250" font-size="32">${xml(face.label)}</text><text x="200" y="290" font-size="14">${xml(face.unavailable ?? "Preview unavailable")}</text></g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replace('width="400" height="560"', 'width="1200" height="1680"'))}`;
}

function woodGrain() {
  const width = 512,
    height = 128;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const wave =
        y + Math.sin(x * 0.014) * 4 + Math.sin(x * 0.037 + y * 0.025) * 1.6;
      const grain = Math.sin(wave * 1.9) * 5 + Math.sin(wave * 5.7) * 2;
      const noise = ((Math.sin(x * 91.31 + y * 73.71) * 41739.11) % 1) * 2;
      const i = (y * width + x) * 4;
      pixels[i] = 218 + grain + noise;
      pixels[i + 1] = 178 + grain + noise;
      pixels[i + 2] = 127 + grain + noise;
      pixels[i + 3] = 255;
    }
  const texture = new THREE.DataTexture(pixels, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1.4, 1.8);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export default function TableDisplayModel({
  variant,
  artwork,
  rotation,
}: {
  variant: DisplayVariant;
  artwork: Record<DisplayFaceKind, DisplayFaceArtwork>;
  rotation: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<{ rotor: THREE.Object3D; render: () => void } | null>(
    null,
  );
  const angle = useRef(rotation);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">(
    "loading",
  );
  angle.current = rotation;
  useEffect(() => {
    if (engine.current) {
      engine.current.rotor.rotation.y = THREE.MathUtils.degToRad(rotation);
      engine.current.render();
    }
  }, [rotation]);
  useEffect(() => {
    const container = host.current!;
    let disposed = false;
    let renderer: THREE.WebGLRenderer | undefined;
    let observer: ResizeObserver | undefined;
    let environmentTarget: THREE.WebGLRenderTarget | undefined;
    let loaded: THREE.Object3D | undefined;
    let pendingFrame = 0;
    const textures = new Set<THREE.Texture>();
    setStatus("loading");
    function release(object: THREE.Object3D) {
      const geometry = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      object.traverse((node) => {
        if (node instanceof THREE.DirectionalLight) node.dispose();
        if (node instanceof THREE.Mesh) {
          geometry.add(node.geometry);
          for (const material of Array.isArray(node.material)
            ? node.material
            : [node.material])
            materials.add(material);
        }
      });
      geometry.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
    }
    const scene = new THREE.Scene();
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.setClearColor(0xf3f1eb, 0);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.9;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        if (!disposed) setStatus("fallback");
      });
      container.append(renderer.domElement);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
      camera.position.set(0, 0.225, 0.5);
      camera.lookAt(0, 0.098, 0);
      const room = new RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(renderer);
      environmentTarget = pmrem.fromScene(room, 0.04);
      scene.environment = environmentTarget.texture;
      scene.environmentIntensity = 0.5;
      room.dispose();
      pmrem.dispose();
      scene.add(new THREE.HemisphereLight(0xfff9ee, 0xbcc5c6, 0.8));
      const key = new THREE.DirectionalLight(0xfff2df, 1.7);
      key.position.set(-0.22, 0.42, 0.35);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = key.shadow.camera.bottom = -0.25;
      key.shadow.camera.right = key.shadow.camera.top = 0.25;
      key.shadow.camera.near = 0.02;
      key.shadow.camera.far = 1.5;
      key.shadow.bias = -0.00015;
      key.shadow.normalBias = 0.0005;
      key.shadow.radius = 3;
      key.target.position.set(0, 0.08, 0);
      scene.add(key, key.target);
      const fill = new THREE.DirectionalLight(0xe3efff, 0.9);
      fill.position.set(0.3, 0.25, -0.25);
      scene.add(fill);
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(4, 4),
        new THREE.ShadowMaterial({ opacity: 0.13 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.0005;
      ground.receiveShadow = true;
      scene.add(ground);
      const render = () => {
        if (disposed || !renderer || pendingFrame) return;
        pendingFrame = requestAnimationFrame(() => {
          pendingFrame = 0;
          if (!disposed) renderer!.render(scene, camera);
        });
      };
      observer = new ResizeObserver(() => {
        const { width, height } = container.getBoundingClientRect();
        if (!width || !height) return;
        renderer!.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        render();
      });
      observer.observe(container);
      const textureLoader = new THREE.TextureLoader();
      void Promise.all([
        new GLTFLoader().loadAsync(modelUrls[variant]),
        ...(["menu", "wifi", "social"] as const).map(async (kind) => {
          const texture = await textureLoader.loadAsync(
            faceSource(artwork[kind]),
          );
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.flipY = false;
          texture.anisotropy = Math.min(
            renderer!.capabilities.getMaxAnisotropy(),
            8,
          );
          textures.add(texture);
          if (disposed) texture.dispose();
          return [kind, texture] as const;
        }),
      ])
        .then(([gltf, ...entries]) => {
          if (disposed) {
            release(gltf.scene);
            return;
          }
          loaded = gltf.scene;
          const maps = Object.fromEntries(entries);
          const grain = woodGrain();
          textures.add(grain);
          loaded.traverse((node) => {
            if (!(node instanceof THREE.Mesh)) return;
            const material = node.material as THREE.MeshStandardMaterial;
            const kind = node.userData.qrKind as DisplayFaceKind | undefined;
            if (kind) {
              // The clear pocket optically exposes the artwork at its surface.
              // Keep print colours exact and crisp instead of refracting the QR.
              node.material = new THREE.MeshBasicMaterial({
                map: maps[kind],
                toneMapped: false,
              });
              material.dispose();
            }
            if (material.name === "beech-wood") {
              material.map = grain;
              material.color.set("#ffffff");
              material.bumpMap = grain;
              material.bumpScale = 0.0002;
              material.needsUpdate = true;
            }
            node.castShadow = !material.name.includes("acrylic") && !kind;
            node.receiveShadow = !kind;
          });
          scene.add(loaded);
          const rotor = loaded.getObjectByName("display-rotor");
          if (!rotor) throw new Error("Model is missing its rotation group");
          rotor.rotation.y = THREE.MathUtils.degToRad(angle.current);
          engine.current = { rotor, render };
          setStatus("ready");
          render();
        })
        .catch(() => {
          if (!disposed) setStatus("fallback");
        });
    } catch {
      setStatus("fallback");
    }
    return () => {
      disposed = true;
      engine.current = null;
      observer?.disconnect();
      cancelAnimationFrame(pendingFrame);
      release(scene);
      textures.forEach((texture) => texture.dispose());
      environmentTarget?.dispose();
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer?.domElement.remove();
    };
  }, [variant, artwork]);
  const kinds: DisplayFaceKind[] =
    variant === "single"
      ? ["menu"]
      : variant === "double"
        ? ["menu", "wifi"]
        : ["menu", "wifi", "social"];
  return (
    <>
      <div
        ref={host}
        className={`td-webgl${status === "fallback" ? " td-webgl--hidden" : ""}`}
      />
      {status === "loading" && (
        <span className="td-model-status" role="status">
          Loading 3D Model…
        </span>
      )}
      {status === "fallback" && (
        <div className="td-model-fallback">
          <p>3D preview is unavailable on this device.</p>
          <div>
            {kinds.map((kind) => (
              <img
                key={kind}
                src={faceSource(artwork[kind])}
                alt={`${artwork[kind].label} QR Design`}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
}
