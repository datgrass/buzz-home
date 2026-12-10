// From Berd (https://github.com/block/berd), Copyright 2026 Block, Inc., Apache-2.0
// (see LICENSES/Apache-2.0-berd.txt). Changed: ported from React to plain three.js.
// The images inside Berd's cube: StackedPlanesContent, ImageSphereContent and
// InnerCubeContent ("cube" and "cubeStatic"), with their image cycle, ported
// from Berd origin/main src/features/projects/artifact/ProjectArtifactRenderer.tsx
// and projectArtifactThreeResources.ts to plain three.js. Each create*()
// returns { object, update(state), dispose() }; update gets the frame's
// { time, delta, camera } like Berd's useFrame.
import * as THREE from "three";
import {
  backdropFragmentShader,
  backdropVertexShader,
  flatProjectionFragmentShader,
  flatProjectionVertexShader,
  roundedPlaneFragmentShader,
  roundedPlaneVertexShader,
} from "./shaders.js";

const NUM_PLANES = 6;
const PLANE_SIZE = 4.2;
const STACK_DEPTH = 3.5;
const PLANE_OPACITY = 0.9;
const PLANE_FADE_DURATION = 3;
const PLANE_CASCADE_OFFSET = 0.15;
const PLANE_CORNER_RADIUS = 0.073;
const INNER_CUBE_SIZE = 7.8;
const SPHERE_RADIUS = 4.5;
const CONTENT_FADE_DURATION = 1.5;

const SCENE_ANIM = {
  breathingAmplitude: 0.4,
  breathingSpeed: 0.3,
  gentleDriftAmplitude: 0.7,
  gentleDriftSpeed: 1,
  imageCycleDuration: 10,
  innerCubeRotationSpeed: 0.6,
  uvDriftSpeed: 1,
};

const tempVecA = new THREE.Vector3();
const tempVecB = new THREE.Vector3();
const tempVecC = new THREE.Vector3();
const tempQuat = new THREE.Quaternion();

function wrapIndex(index, length) {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

function textureAt(textures, index) {
  return textures[wrapIndex(index, textures.length)];
}

function smoothstep(value) {
  return value * value * (3 - 2 * value);
}

function makeImageCycle(initialIndex, textureCount) {
  const normalizedIndex = wrapIndex(initialIndex, textureCount);
  return {
    currentIndex: normalizedIndex,
    fadeProgress: 0,
    isFading: false,
    lastCycleTime: 0,
    nextCycleVariance: (Math.random() - 0.5) * 10,
    nextIndex: wrapIndex(normalizedIndex + 1, textureCount),
    transitionEndTime: 0,
  };
}

function triggerNextImage(cycle, textureCount) {
  if (cycle.isFading) return;
  cycle.nextIndex = wrapIndex(cycle.currentIndex + 1, textureCount);
  cycle.fadeProgress = 0;
  cycle.isFading = true;
}

// Tile content never transitions between modes, so runtime.isTransitioning
// is always false here.
function advanceImageCycle({ cycle, delta, fadeDuration, textureCount, time, totalDuration = fadeDuration }) {
  if (textureCount <= 0) return;
  const blocked = time - cycle.transitionEndTime < 2.0;
  const cycleDuration = SCENE_ANIM.imageCycleDuration + cycle.nextCycleVariance;
  if (!blocked && !cycle.isFading && time - cycle.lastCycleTime > cycleDuration) {
    cycle.lastCycleTime = time;
    cycle.nextCycleVariance = (Math.random() - 0.5) * 10;
    triggerNextImage(cycle, textureCount);
  }
  if (cycle.isFading) {
    cycle.fadeProgress += delta / totalDuration;
    if (cycle.fadeProgress >= 1) {
      cycle.fadeProgress = 0;
      cycle.isFading = false;
      cycle.currentIndex = cycle.nextIndex;
      cycle.nextIndex = wrapIndex(cycle.currentIndex + 1, textureCount);
    }
  }
}

function disposeTree(object) {
  object.traverse((child) => {
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    materials.forEach((material) => material.dispose());
  });
}

function createStackedPlanes(textures, imageIndex) {
  const group = new THREE.Group();
  group.renderOrder = -1000;
  const cycle = makeImageCycle(imageIndex, textures.length);
  const initialTexture = textureAt(textures, imageIndex);
  const backdrop = new THREE.Mesh(
    new THREE.BoxGeometry(PLANE_SIZE * 1.56, PLANE_SIZE * 1.56, STACK_DEPTH * 2.6),
    new THREE.ShaderMaterial({
      depthTest: false,
      fragmentShader: backdropFragmentShader,
      side: THREE.BackSide,
      transparent: true,
      uniforms: {
        uBoxSize: { value: new THREE.Vector3((PLANE_SIZE * 1.56) / 2, (PLANE_SIZE * 1.56) / 2, STACK_DEPTH * 1.3) },
        uMap: { value: initialTexture },
        uMapNext: { value: initialTexture },
        uMix: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: backdropVertexShader,
    }),
  );
  group.add(backdrop);
  const planeMaterial = (opacity) =>
    new THREE.ShaderMaterial({
      depthTest: false,
      fragmentShader: roundedPlaneFragmentShader,
      side: THREE.DoubleSide,
      transparent: true,
      uniforms: { uMap: { value: initialTexture }, uOpacity: { value: opacity }, uRadius: { value: PLANE_CORNER_RADIUS } },
      vertexShader: roundedPlaneVertexShader,
    });
  const meshesA = [];
  const meshesB = [];
  const halfDepth = STACK_DEPTH / 2;
  for (let i = 0; i < NUM_PLANES; i += 1) {
    const holder = new THREE.Group();
    holder.position.set(0, 0, -halfDepth + (STACK_DEPTH / (NUM_PLANES - 1)) * i);
    const meshA = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_SIZE, PLANE_SIZE), planeMaterial(PLANE_OPACITY));
    const meshB = new THREE.Mesh(new THREE.PlaneGeometry(PLANE_SIZE, PLANE_SIZE), planeMaterial(0));
    meshB.position.set(0, 0, 0.001);
    holder.add(meshA, meshB);
    group.add(holder);
    meshesA.push(meshA);
    meshesB.push(meshB);
  }
  let antiParallelRot = 0;

  return {
    object: group,
    update({ time, delta, camera }) {
      advanceImageCycle({
        cycle,
        delta,
        fadeDuration: PLANE_FADE_DURATION,
        textureCount: textures.length,
        time,
        totalDuration: PLANE_FADE_DURATION + PLANE_CASCADE_OFFSET * (NUM_PLANES - 1) * PLANE_FADE_DURATION,
      });
      const texCurrent = textureAt(textures, cycle.currentIndex);
      const texNext = textureAt(textures, cycle.nextIndex);
      for (let i = 0; i < NUM_PLANES; i += 1) {
        const planeOffset = i * PLANE_CASCADE_OFFSET;
        const localProgress = cycle.isFading
          ? Math.min(1, Math.max(0, (cycle.fadeProgress - planeOffset) / (1 - PLANE_CASCADE_OFFSET * (NUM_PLANES - 1))))
          : 0;
        const eased = smoothstep(localProgress);
        meshesA[i].material.uniforms.uMap.value = texCurrent;
        meshesB[i].material.uniforms.uMap.value = texNext;
        meshesA[i].material.uniforms.uOpacity.value = PLANE_OPACITY * (1 - eased);
        meshesB[i].material.uniforms.uOpacity.value = PLANE_OPACITY * eased;
      }
      const midOffset = ((NUM_PLANES - 1) / 2) * PLANE_CASCADE_OFFSET;
      const midProgress = cycle.isFading
        ? Math.min(1, Math.max(0, (cycle.fadeProgress - midOffset) / (1 - PLANE_CASCADE_OFFSET * (NUM_PLANES - 1))))
        : 0;
      backdrop.material.uniforms.uMap.value = texCurrent;
      backdrop.material.uniforms.uMapNext.value = texNext;
      backdrop.material.uniforms.uMix.value = smoothstep(midProgress);

      const worldPos = group.getWorldPosition(tempVecA);
      tempVecB.copy(camera.position).sub(worldPos).normalize();
      tempVecC.set(0, 0, 1).applyQuaternion(group.getWorldQuaternion(tempQuat));
      const dotZ = Math.abs(tempVecB.dot(tempVecC));
      const threshold = 0.75;
      const maxRotation = 0.35;
      let targetRotY = 0;
      if (dotZ < threshold) {
        const t = 1 - dotZ / threshold;
        const crossSign = Math.sign(tempVecB.x * tempVecC.z - tempVecB.z * tempVecC.x) || 1;
        targetRotY = t * t * maxRotation * crossSign;
      }
      antiParallelRot += (targetRotY - antiParallelRot) * 0.05;
      group.rotation.y = antiParallelRot;
      group.position.x = Math.sin(time * 0.08 * SCENE_ANIM.gentleDriftSpeed) * 0.15 * SCENE_ANIM.gentleDriftAmplitude;
      group.position.y = Math.cos(time * 0.06 * SCENE_ANIM.gentleDriftSpeed) * 0.1 * SCENE_ANIM.gentleDriftAmplitude;
      const breatheWave =
        Math.sin(time * 1.8 * SCENE_ANIM.breathingSpeed) * 0.6 + Math.sin(time * 1.14 * SCENE_ANIM.breathingSpeed) * 0.4;
      group.scale.setScalar(1 - 0.075 * SCENE_ANIM.breathingAmplitude + 0.075 * SCENE_ANIM.breathingAmplitude * breatheWave);
    },
    dispose: () => disposeTree(group),
  };
}

function createImageSphere(textures, imageIndex) {
  const group = new THREE.Group();
  group.renderOrder = -1000;
  const cycle = makeImageCycle(imageIndex, textures.length);
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    fragmentShader: flatProjectionFragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
    uniforms: {
      uBoundsMin: { value: new THREE.Vector3(-SPHERE_RADIUS, -SPHERE_RADIUS, -SPHERE_RADIUS) },
      uBoundsSize: { value: new THREE.Vector3(SPHERE_RADIUS * 2, SPHERE_RADIUS * 2, SPHERE_RADIUS * 2) },
      uMix: { value: 0 },
      uOpacity: { value: 0.9 },
      uTexture: { value: null },
      uTexture2: { value: null },
    },
    vertexShader: flatProjectionVertexShader,
  });
  group.add(new THREE.Mesh(new THREE.SphereGeometry(SPHERE_RADIUS, 64, 64), material));

  return {
    object: group,
    update({ time, delta }) {
      advanceImageCycle({ cycle, delta, fadeDuration: CONTENT_FADE_DURATION, textureCount: textures.length, time });
      material.uniforms.uTexture.value = textureAt(textures, cycle.currentIndex);
      material.uniforms.uTexture2.value = textureAt(textures, cycle.nextIndex);
      material.uniforms.uMix.value = cycle.isFading ? cycle.fadeProgress : 0;
      const breatheWave =
        Math.sin(time * 1.2 * SCENE_ANIM.breathingSpeed) * 0.6 + Math.sin(time * 0.8 * SCENE_ANIM.breathingSpeed) * 0.4;
      group.scale.setScalar(1 - 0.05 * SCENE_ANIM.breathingAmplitude + 0.05 * SCENE_ANIM.breathingAmplitude * breatheWave);
    },
    dispose: () => disposeTree(group),
  };
}

function createInnerCube(textures, imageIndex, mode) {
  const group = new THREE.Group();
  group.renderOrder = -1000;
  const cube = new THREE.Group();
  group.add(cube);
  const cycle = makeImageCycle(imageIndex, textures.length);
  const drifts = [
    { sx: 0.02, sy: 0.01 },
    { sx: -0.02, sy: 0.015 },
    { sx: 0.01, sy: 0.02 },
    { sx: -0.01, sy: -0.02 },
    { sx: 0.015, sy: -0.01 },
    { sx: -0.015, sy: 0.01 },
  ];
  const faceMaterials = (texture, opacity) =>
    Array.from(
      { length: 6 },
      () => new THREE.MeshBasicMaterial({ depthTest: false, map: texture, opacity, side: THREE.FrontSide, transparent: true }),
    );
  const materialsA = faceMaterials(textureAt(textures, imageIndex), 0.9);
  const materialsB = faceMaterials(textureAt(textures, imageIndex + 1), 0);
  cube.add(new THREE.Mesh(new THREE.BoxGeometry(INNER_CUBE_SIZE, INNER_CUBE_SIZE, INNER_CUBE_SIZE), materialsA));
  cube.add(new THREE.Mesh(new THREE.BoxGeometry(INNER_CUBE_SIZE, INNER_CUBE_SIZE, INNER_CUBE_SIZE), materialsB));
  const clones = new Set();

  // applyProjectArtifactCubeTexture: "cubeStatic" drifts each face's UVs on
  // its own clone of the texture.
  const applyCubeTexture = (material, texture, face, time) => {
    let map = texture;
    if (mode !== "cubeStatic") {
      if (material.map !== texture) {
        material.map = texture;
        material.needsUpdate = true;
      }
    } else {
      if (!clones.has(material.map)) {
        material.map = texture.clone();
        material.map.userData.sourceTextureUuid = texture.uuid;
        clones.add(material.map);
        material.needsUpdate = true;
      }
      map = material.map;
      if (map.userData.sourceTextureUuid !== texture.uuid) {
        map.image = texture.image;
        map.colorSpace = texture.colorSpace;
        map.needsUpdate = true;
        map.userData.sourceTextureUuid = texture.uuid;
      }
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.offset.x = drifts[face].sx * time * SCENE_ANIM.uvDriftSpeed;
      map.offset.y = drifts[face].sy * time * SCENE_ANIM.uvDriftSpeed;
    }
  };

  return {
    object: group,
    update({ time, delta }) {
      advanceImageCycle({ cycle, delta, fadeDuration: CONTENT_FADE_DURATION, textureCount: textures.length, time });
      const texA = textureAt(textures, cycle.currentIndex);
      const texB = textureAt(textures, cycle.nextIndex);
      const mix = cycle.isFading ? cycle.fadeProgress : 0;
      materialsA.forEach((material, index) => {
        applyCubeTexture(material, texA, index, time);
        material.opacity = 0.9 * (1 - mix);
      });
      materialsB.forEach((material, index) => {
        applyCubeTexture(material, texB, index, time);
        material.opacity = 0.9 * mix;
      });
      if (mode === "cube") {
        cube.rotation.x += 0.001 * SCENE_ANIM.innerCubeRotationSpeed;
        cube.rotation.y += 0.002 * SCENE_ANIM.innerCubeRotationSpeed;
      }
      const breatheWave =
        Math.sin(time * 1.0 * SCENE_ANIM.breathingSpeed) * 0.6 + Math.sin(time * 0.7 * SCENE_ANIM.breathingSpeed) * 0.4;
      group.scale.setScalar(1 - 0.07 * SCENE_ANIM.breathingAmplitude + 0.07 * SCENE_ANIM.breathingAmplitude * breatheWave);
    },
    dispose() {
      clones.forEach((texture) => texture.dispose());
      disposeTree(group);
    },
  };
}

// MemoryContent.
export function createMemoryContent(mode, textures, imageIndex) {
  if (mode === "planes") return createStackedPlanes(textures, imageIndex);
  if (mode === "sphere") return createImageSphere(textures, imageIndex);
  return createInnerCube(textures, imageIndex, mode === "cubeStatic" ? "cubeStatic" : "cube");
}
