/*! Ported from Berd (https://github.com/block/berd), Copyright 2026 Block, Inc.,
 * Apache-2.0: see LICENSES/Apache-2.0-berd.txt. Changed: ported from React to plain three.js. */
// Berd's workspace-tile cube in plain three.js, bundled by build.mjs into the
// generated section at the end of ../plugin.js. Ported from Berd origin/main
// src/features/projects/artifact/ProjectArtifactRenderer.tsx (the "tile"
// variant of PrototypeCube, ArtifactScene, SceneEnvironment and the Canvas
// setup) plus react-three-fiber 9.7 Canvas defaults and drei 10.7.8's
// MeshTransmissionMaterial render passes. Differences from Berd:
// - Lighting is three's RoomEnvironment, not Berd's studio_soft.exr, so
//   the lighting loads nothing from the network.
// - The 37 project images load at runtime from Berd's public CDN (see
//   CUBE_IMAGE_BASE), pinned to one catalog version instead of Berd's
//   latest.json lookup and local asset cache.
// - Content modes come from the seed only, not from chat counts.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshTransmissionMaterialImpl } from "./mesh-transmission-material.js";
import { createMemoryContent } from "./content.js";
// Filled in by build.mjs from Berd's Cube_A_v001.gltf.
import { CUBE_MODEL } from "cube-model";

// Berd's 37 project images (1024 px WebP), from the artifact CDN Berd
// downloads them from (berd src-tauri/src/commands/artifacts.rs:
// ARTIFACT_CDN_BASE + <catalog version>/assets/project-images/memory-NN.webp).
// The CDN sends `access-control-allow-origin: *`, so they can be WebGL textures.
const CUBE_IMAGE_BASE =
  "https://dwwgwmfqqjotj.cloudfront.net/artifacts/20260925T154625166Z/assets/project-images/";
const CUBE_IMAGE_COUNT = 37;
const cubeImageUrl = (index) => `${CUBE_IMAGE_BASE}memory-${String(index + 1).padStart(2, "0")}.webp`;

const CUBE_UNIFORM_SIZE = 5;
const IDLE_THRESHOLD_MS = 30_000;
const SLEEP_THRESHOLD_MS = 300_000;
const TILE_VISUAL_READY_FRAME_DELAY = 3;

const MATERIAL_ANIM = {
  roughness: { min: 0.02, max: 0.075, speed: 2.2 },
  thickness: { min: 0.3, max: 0.6, speed: 0.4 },
  chromaticAberration: { min: 0, max: 0.03, speed: 1 },
  distortion: { min: 0, max: 0, speed: 1 },
  distortionScale: { min: 0.05, max: 0.4, speed: 1 },
  anisotropy: { min: 0, max: 0.3, speed: 1 },
  iridescence: { min: 0, max: 0, speed: 1 },
  iridescenceIOR: { min: 1, max: 1, speed: 1 },
};

const SCENE_ANIM = {
  baseTiltAmplitude: 1,
  baseTiltSpeed: 1,
  floatingBobAmplitude: 1,
  floatingBobSpeed: 1,
  idleFrostAmount: 1,
  contentMicroDriftSpeed: 3,
  contentMicroDriftX: 2.05,
  contentMicroDriftY: 5,
  contentMicroDriftZ: 3,
};

// deriveProjectArtifactState.ts: CONTENT_MODES, hashText, and
// selectTileProjectImageUrls (projectArtifactAssets.ts) for tiles.
const CONTENT_MODES = ["planes", "sphere", "cube", "cubeStatic"];
const TILE_IMAGE_COUNT = 3;

function hashText(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function tileArtifact(projectId, name) {
  const seed = hashText([projectId, name.trim() || "Untitled project"].join("::"));
  const start = Math.abs(seed) % CUBE_IMAGE_COUNT;
  const images = [];
  for (let offset = 0; offset < Math.min(TILE_IMAGE_COUNT, CUBE_IMAGE_COUNT); offset += 1) {
    images.push((start + offset) % CUBE_IMAGE_COUNT);
  }
  return { seed, contentMode: CONTENT_MODES[seed % CONTENT_MODES.length], images };
}

// Like drei's useTexture (TextureLoader) plus useMemoryTextures' settings.
function loadTexture(index) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearFilter;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.needsUpdate = true;
      resolve(texture);
    };
    image.onerror = () => reject(new Error(`cube image ${index + 1} failed to load`));
    image.src = cubeImageUrl(index);
  });
}

const EFFECTS = {
  envIntensity: 0.5,
  envMapIntensity: 1,
  iridescenceBoost: 0.1,
  roughnessBoost: -0.05,
};

const TILE_CAMERA = { position: [7.1, 8.25, 7.1], fov: 36, near: 1, far: 100 };
const TILE_DPR = [1, 1.25];

/** Persists across Home visits so tile cubes skip the first-load fade on return. */
let tileHasRevealed = false;

function wave01(time, f1, f2, offset = 0) {
  return (Math.sin(time * f1 + offset) * 0.6 + Math.sin(time * f2 + offset * 1.3) * 0.4) * 0.5 + 0.5;
}

function animatedMaterialValue(prop, time, f1, f2, offset = 0) {
  if (prop.speed === 0) return prop.min;
  const t = wave01(time, f1 * prop.speed, f2 * prop.speed, offset);
  return prop.min + (prop.max - prop.min) * t;
}

function decodeBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

// Same layout GLTFLoader builds for the model's one primitive: a Uint16
// index and an interleaved position/normal/uv buffer.
let cubeGeometry = null;
function getCubeGeometry() {
  if (cubeGeometry) return cubeGeometry;
  const buffer = decodeBase64(CUBE_MODEL.buffer);
  const geometry = new THREE.BufferGeometry();
  const index = CUBE_MODEL.index;
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, index.byteOffset, index.count), 1));
  const vertices = CUBE_MODEL.vertices;
  const interleaved = new THREE.InterleavedBuffer(
    new Float32Array(buffer, vertices.byteOffset, (vertices.byteLength / 4) | 0),
    vertices.byteStride / 4,
  );
  for (const attribute of vertices.attributes) {
    geometry.setAttribute(
      attribute.name,
      new THREE.InterleavedBufferAttribute(interleaved, attribute.itemSize, attribute.byteOffset / 4, false),
    );
  }
  cubeGeometry = geometry;
  return geometry;
}

export function webglAvailable() {
  return typeof window !== "undefined" && typeof window.WebGL2RenderingContext !== "undefined";
}

/**
 * Mounts one tile cube into `container` (it fills it), with Berd's images and
 * content mode for the workspace `projectId` and `name`. Returns a handle with
 * `impulse(deltaX, deltaY)` for Berd's pointer wobble and `dispose()`, or
 * null when WebGL isn't available. The canvas stays hidden until the images
 * have loaded; then `onReady` runs. `onLost` runs if the WebGL context is
 * lost or the images fail to load.
 */
export function mountTileCube(container, { accentColor, projectId = "", name = "", onReady, onLost } = {}) {
  if (!webglAvailable()) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
      stencil: false,
    });
  } catch {
    return null;
  }

  // react-three-fiber 9 Canvas defaults.
  THREE.ColorManagement.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.setClearColor("#000000", 0);
  renderer.setClearAlpha(0);

  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.background = "transparent";
  canvas.style.transform = "translateZ(0)";
  // Berd fades the tile in after a few frames, only the first time.
  canvas.style.opacity = "0";
  canvas.style.transition = tileHasRevealed ? "" : "opacity 200ms";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = null;
  scene.environmentIntensity = EFFECTS.envIntensity;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = environment;

  const camera = new THREE.PerspectiveCamera(TILE_CAMERA.fov, 1, TILE_CAMERA.near, TILE_CAMERA.far);
  camera.position.set(...TILE_CAMERA.position);
  camera.lookAt(0, 0, 0);

  const ambient = new THREE.AmbientLight("#f5f0eb", 0.4);
  scene.add(ambient);

  // Glass tint: white halfway to the project color (useGlassTint).
  const glassTint = new THREE.Color("#ffffff").lerp(new THREE.Color(accentColor ?? "#d9ddb0"), 0.5);

  const material = new MeshTransmissionMaterialImpl(4, false);
  Object.assign(material, {
    anisotropy: 0,
    attenuationDistance: 4.8,
    chromaticAberration: 0.01,
    distortion: 0,
    distortionScale: 0,
    iridescence: 0,
    iridescenceIOR: 1,
    iridescenceThicknessRange: [0, 400],
    thickness: 0.5,
    side: THREE.FrontSide,
    anisotropicBlur: 0,
    transmission: 0,
    _transmission: 1,
  });
  material.attenuationColor.copy(glassTint);
  material.color.copy(glassTint);
  const backside = true;
  const backsideThickness = 0.5;
  const backsideEnvMapIntensity = 1;
  const thickness = 0.5;
  const discardMaterial = new THREE.ShaderMaterial({
    vertexShader: "void main() { }",
    fragmentShader: "void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0); discard;  }",
  });
  const fboSettings = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType };
  const fboBack = new THREE.WebGLRenderTarget(1, 1, fboSettings);
  const fboMain = new THREE.WebGLRenderTarget(1, 1, fboSettings);
  material.buffer = fboMain.texture;

  const group = new THREE.Group();
  const shell = new THREE.Mesh(getCubeGeometry(), material);
  shell.name = "CubeShell";
  shell.scale.setScalar(CUBE_UNIFORM_SIZE);
  group.add(shell);
  // Berd's contentRef group, a sibling of the shell, filled once the images load.
  const contentGroup = new THREE.Group();
  group.add(contentGroup);
  scene.add(group);
  const artifact = tileArtifact(projectId, name);
  let content = null;
  let textures = [];

  // Motion state (PrototypeCube refs). Tiles aren't interactive in Berd, so
  // the cursor stays centred, there is no drag or click, and the cube goes
  // idle (frosts) 30 s after mounting.
  const lastInteractionTime = Date.now();
  let proximityEnergy = 0;
  let idleFrost = 0;
  const hoverSpin = { x: 0, y: 0 };
  const hoverSpinVelocity = { x: 0, y: 0 };
  const previousHoverSpin = { x: 0, y: 0 };

  let width = 0;
  let height = 0;
  function resize() {
    const w = container.offsetWidth;
    const h = container.offsetHeight;
    if (w <= 0 || h <= 0 || (w === width && h === height)) return;
    width = w;
    height = h;
    const target = typeof window.devicePixelRatio === "number" ? window.devicePixelRatio : 2;
    const dpr = Math.min(Math.max(TILE_DPR[0], target), TILE_DPR[1]);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fboBack.setSize(w * dpr, h * dpr);
    fboMain.setSize(w * dpr, h * dpr);
  }
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  observer?.observe(container);
  resize();

  // drei MeshTransmissionMaterial's useFrame: render the scene behind the
  // glass into the backside and main buffers.
  function transmissionPasses() {
    if (!material.visible || material._transmission === 0) return;
    const oldTone = renderer.toneMapping;
    const oldBg = scene.background;
    const oldEnvMapIntensity = material.envMapIntensity;
    renderer.toneMapping = THREE.NoToneMapping;
    shell.material = discardMaterial;
    if (backside) {
      renderer.setRenderTarget(fboBack);
      renderer.render(scene, camera);
      shell.material = material;
      material.buffer = fboBack.texture;
      material.thickness = backsideThickness;
      material.side = THREE.BackSide;
      material.needsUpdate = true;
      material.envMapIntensity = backsideEnvMapIntensity;
    }
    renderer.setRenderTarget(fboMain);
    renderer.render(scene, camera);
    shell.material = material;
    material.thickness = thickness;
    material.side = THREE.FrontSide;
    if (backside) material.needsUpdate = true;
    material.buffer = fboMain.texture;
    material.envMapIntensity = oldEnvMapIntensity;
    scene.background = oldBg;
    renderer.setRenderTarget(null);
    renderer.toneMapping = oldTone;
  }

  // PrototypeCube's useFrame, tile variant.
  function animate(time, delta) {
    const now = Date.now();
    const isIdle = now - lastInteractionTime > IDLE_THRESHOLD_MS;
    const isDormant = now - lastInteractionTime > SLEEP_THRESHOLD_MS;

    // Cursor at the centre and not hovered: Berd's target proximity is 1.
    proximityEnergy += (1 - proximityEnergy) * 0.02;
    const targetFrost = isIdle || isDormant ? 0.8 * SCENE_ANIM.idleFrostAmount : 0;
    idleFrost += (targetFrost - idleFrost) * 0.005;

    const spinDelta = Math.min(delta, 1 / 30);
    const spring = 8.2;
    const damping = 0.965 ** (spinDelta * 60);
    for (const axis of ["x", "y"]) {
      hoverSpinVelocity[axis] += -hoverSpin[axis] * spring * spinDelta;
      hoverSpinVelocity[axis] *= damping;
      hoverSpin[axis] = THREE.MathUtils.clamp(hoverSpin[axis] + hoverSpinVelocity[axis] * spinDelta, -0.72, 0.72);
      if (Math.abs(hoverSpin[axis]) < 0.0001) hoverSpin[axis] = 0;
      if (Math.abs(hoverSpinVelocity[axis]) < 0.0001) hoverSpinVelocity[axis] = 0;
    }

    const tileMotionScale = 0.55;
    const bobY =
      (Math.sin(time * 0.6 * SCENE_ANIM.floatingBobSpeed) * 0.08 +
        Math.sin(time * 0.23 * SCENE_ANIM.floatingBobSpeed) * 0.04) *
      SCENE_ANIM.floatingBobAmplitude *
      tileMotionScale;
    const bobX = Math.sin(time * 0.4 * SCENE_ANIM.floatingBobSpeed + 1) * 0.03 * SCENE_ANIM.floatingBobAmplitude * tileMotionScale;

    shell.scale.setScalar(CUBE_UNIFORM_SIZE);

    const energy = 1 + proximityEnergy * 0.5;
    material.roughness = Math.max(
      0,
      animatedMaterialValue(MATERIAL_ANIM.roughness, time, 0.16, 0.1) + idleFrost * 0.15 + EFFECTS.roughnessBoost,
    );
    material.thickness = animatedMaterialValue(MATERIAL_ANIM.thickness, time, 0.44, 0.28, 2);
    material.chromaticAberration = animatedMaterialValue(MATERIAL_ANIM.chromaticAberration, time, 0.6, 0.38, 3) * energy;
    material.distortion = animatedMaterialValue(MATERIAL_ANIM.distortion, time, 0.2, 0.13, 4) * energy;
    material.distortionScale = animatedMaterialValue(MATERIAL_ANIM.distortionScale, time, 0.09, 0.055, 5);
    material.anisotropy = animatedMaterialValue(MATERIAL_ANIM.anisotropy, time, 0.07, 0.045, 7);
    material.iridescence = animatedMaterialValue(MATERIAL_ANIM.iridescence, time, 0.065, 0.04, 8) + EFFECTS.iridescenceBoost;
    material.iridescenceIOR = animatedMaterialValue(MATERIAL_ANIM.iridescenceIOR, time, 0.04, 0.025, 9);
    material.envMapIntensity = EFFECTS.envMapIntensity;
    material.attenuationColor.copy(glassTint);
    material.color.copy(glassTint);

    const baseTiltX = Math.sin(time * 0.15 * SCENE_ANIM.baseTiltSpeed) * 0.015 * SCENE_ANIM.baseTiltAmplitude;
    const baseTiltZ = Math.cos(time * 0.12 * SCENE_ANIM.baseTiltSpeed) * 0.01 * SCENE_ANIM.baseTiltAmplitude;
    group.rotation.z += (baseTiltZ - group.rotation.z) * 0.03;

    // Tiles have no orbit controls, so the camera azimuth stays 0.
    const combinedAngle = group.rotation.y;
    const wrapped = (((combinedAngle % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)) - Math.PI / 4;
    const force = -Math.sin(2 * wrapped);
    const antiFlatStrength = 0.006;
    const tileSpinDeltaX = hoverSpin.x - previousHoverSpin.x;
    const tileSpinDeltaY = hoverSpin.y - previousHoverSpin.y;
    previousHoverSpin.x = hoverSpin.x;
    previousHoverSpin.y = hoverSpin.y;
    group.rotation.y += force * antiFlatStrength + tileSpinDeltaY;
    group.rotation.x += tileSpinDeltaX;
    group.rotation.x += (baseTiltX - group.rotation.x) * 0.045;

    group.position.x += (bobX - group.position.x) * 0.06;
    group.position.y += (0.25 + bobY - group.position.y) * 0.06;
    group.position.z += (0 - group.position.z) * 0.06;

    // Content micro drift (tiles have no drag lag or scroll parallax).
    const driftSpeed = SCENE_ANIM.contentMicroDriftSpeed;
    contentGroup.rotation.x =
      (Math.sin(time * 0.17 * driftSpeed + 1.3) * 0.04 + Math.sin(time * 0.31 * driftSpeed) * 0.02) *
      SCENE_ANIM.contentMicroDriftX;
    contentGroup.rotation.y =
      (Math.sin(time * 0.13 * driftSpeed + 2.7) * 0.03 + Math.cos(time * 0.23 * driftSpeed) * 0.02) *
      SCENE_ANIM.contentMicroDriftY;
    contentGroup.rotation.z =
      (Math.sin(time * 0.11 * driftSpeed + 4.1) * 0.04 + Math.cos(time * 0.19 * driftSpeed) * 0.02) *
      SCENE_ANIM.contentMicroDriftZ;
    contentGroup.position.z = 0;
  }

  // Elapsed seconds and frame delta, as r3f's state.clock gives useFrame.
  const startedAt = performance.now();
  let lastFrameAt = startedAt;
  let frame = 0;
  let framesRendered = 0;
  let disposed = false;
  function loop() {
    frame = requestAnimationFrame(loop);
    resize();
    if (!content || width <= 0 || height <= 0) return;
    const nowMs = performance.now();
    const delta = (nowMs - lastFrameAt) / 1000;
    lastFrameAt = nowMs;
    const time = (nowMs - startedAt) / 1000;
    scene.environmentIntensity = EFFECTS.envIntensity;
    // Berd's frame order: glass passes see the content, the main render
    // doesn't (useFrame priorities 0, 0.5, 1, 2), so it shows only through
    // the glass.
    transmissionPasses();
    animate(time, delta);
    content.update({ time, delta, camera });
    contentGroup.visible = false;
    renderer.render(scene, camera);
    contentGroup.visible = true;
    framesRendered += 1;
    if (framesRendered === TILE_VISUAL_READY_FRAME_DELAY) {
      if (!tileHasRevealed) tileHasRevealed = true;
      canvas.style.opacity = "1";
      onReady?.();
    }
  }

  // Berd's Suspense: nothing renders until the textures have loaded.
  Promise.all(artifact.images.map(loadTexture)).then(
    (loaded) => {
      if (disposed) {
        loaded.forEach((texture) => texture.dispose());
        return;
      }
      textures = loaded;
      content = createMemoryContent(artifact.contentMode, textures, 0);
      contentGroup.add(content.object);
    },
    (error) => {
      if (disposed) return;
      console.warn("[buzz-home] cube images failed to load", error);
      onLost?.();
    },
  );

  const handleContextLost = (event) => {
    event.preventDefault();
    onLost?.();
  };
  canvas.addEventListener("webglcontextlost", handleContextLost);
  frame = requestAnimationFrame(loop);

  return {
    canvas,
    // ProjectArtifactWidget's motion impulse into PrototypeCube's tile spin.
    impulse(deltaX, deltaY) {
      hoverSpinVelocity.x = THREE.MathUtils.clamp(hoverSpinVelocity.x + deltaY * 11.5, -5, 5);
      hoverSpinVelocity.y = THREE.MathUtils.clamp(hoverSpinVelocity.y + deltaX * 11.5, -5, 5);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      content?.dispose();
      textures.forEach((texture) => texture.dispose());
      canvas.removeEventListener("webglcontextlost", handleContextLost);
      material.dispose();
      discardMaterial.dispose();
      fboBack.dispose();
      fboMain.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
