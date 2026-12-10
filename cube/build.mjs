// Builds the cube bundle into the generated section at the end of ../plugin.js.
//   cd cube && npm ci
//   node build.mjs          rewrite the section in ../plugin.js
//   node build.mjs --check  exit 1 if ../plugin.js doesn't match a fresh build
// Only the section between the BEGIN/END GENERATED markers is touched.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const PLUGIN = here("../plugin.js");
const BEGIN = "// ---- BEGIN GENERATED: cube bundle. Don't edit by hand: edit cube/ and run `node cube/build.mjs`. ----";
const END = "// ---- END GENERATED: cube bundle ----";

// Berd's model (src/features/projects/artifact/assets/models/Cube_A_v001.gltf):
// one mesh, an index and an interleaved position/normal/uv buffer, inline.
function cubeModel() {
  const gltf = JSON.parse(readFileSync(here("Cube_A_v001.gltf"), "utf8"));
  const primitive = gltf.meshes[0].primitives[0];
  const [buffer] = gltf.buffers;
  const prefix = "data:application/octet-stream;base64,";
  if (gltf.buffers.length !== 1 || !buffer.uri.startsWith(prefix)) throw new Error("expected one inline buffer");
  const indexAccessor = gltf.accessors[primitive.indices];
  if (indexAccessor.componentType !== 5123) throw new Error("expected Uint16 indices");
  const indexView = gltf.bufferViews[indexAccessor.bufferView];
  const names = { POSITION: "position", NORMAL: "normal", TEXCOORD_0: "uv" };
  const sizes = { VEC2: 2, VEC3: 3 };
  let vertexView;
  const attributes = Object.entries(primitive.attributes).map(([key, id]) => {
    const accessor = gltf.accessors[id];
    const view = gltf.bufferViews[accessor.bufferView];
    if (vertexView && view !== vertexView) throw new Error("expected one interleaved vertex buffer");
    if (accessor.componentType !== 5126 || !names[key]) throw new Error(`unexpected attribute ${key}`);
    vertexView = view;
    return { name: names[key], itemSize: sizes[accessor.type], byteOffset: accessor.byteOffset ?? 0 };
  });
  return {
    buffer: buffer.uri.slice(prefix.length),
    index: { byteOffset: (indexView.byteOffset ?? 0) + (indexAccessor.byteOffset ?? 0), count: indexAccessor.count },
    vertices: { byteOffset: vertexView.byteOffset ?? 0, byteLength: vertexView.byteLength, byteStride: vertexView.byteStride, attributes },
  };
}

const modelPlugin = {
  name: "cube-model",
  setup(b) {
    b.onResolve({ filter: /^cube-model$/ }, () => ({ path: "cube-model", namespace: "cube-model" }));
    b.onLoad({ filter: /.*/, namespace: "cube-model" }, () => ({
      contents: `export const CUBE_MODEL = ${JSON.stringify(cubeModel())};`,
      loader: "js",
    }));
  },
};

const result = await build({
  entryPoints: [here("cube.js")],
  bundle: true,
  format: "iife",
  globalName: "cube",
  minify: true,
  target: "safari16",
  legalComments: "eof",
  write: false,
  plugins: [modelPlugin],
  logLevel: "warning",
});
const bundle = result.outputFiles[0].text.trimEnd();
const section = [
  BEGIN,
  "// Berd's workspace-tile cube: three.js 0.185.1, drei 10.7.8's glass material, Berd's model.",
  "// The 37 project images aren't bundled: cube.js loads them at runtime from Berd's public CDN.",
  "// loadCubeBundle() evaluates it on first use and returns { webglAvailable, mountTileCube }.",
  "function loadCubeBundle() {",
  bundle,
  "return cube;",
  "}",
  END,
].join("\n");

const current = readFileSync(PLUGIN, "utf8");
const start = current.indexOf(BEGIN);
const end = current.indexOf(END);
const next =
  start === -1
    ? `${current.trimEnd()}\n\n${section}\n`
    : `${current.slice(0, start)}${section}${current.slice(end + END.length)}`;

if (process.argv.includes("--check")) {
  if (start === -1 || end === -1) {
    console.error("plugin.js has no generated cube section. Run: node cube/build.mjs");
    process.exit(1);
  }
  if (next !== current) {
    console.error("plugin.js's cube section doesn't match a fresh build. Run: node cube/build.mjs");
    process.exit(1);
  }
  console.log(`ok: plugin.js cube section matches a fresh build (${section.length} bytes)`);
} else {
  writeFileSync(PLUGIN, next);
  console.log(`wrote plugin.js cube section (${section.length} bytes)`);
}
