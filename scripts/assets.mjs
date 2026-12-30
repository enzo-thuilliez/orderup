// Turns the models in assets/src into what the kitchen loads: npm run assets.
// Each part takes its colour from the palette: name its material after a colour in
// packages/web/src/scene/atlas.json. Output has one mesh, one material and no texture, except for
// the files in NAMED and models with bones, which keep one mesh per part.
// `--check` writes nothing. It fails when the output is not what the sources give, when a file has
// no row in ASSETS.md, or when the assets are too big (ADR-018). CI runs it.
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  getBounds,
  join,
  joinPrimitives,
  meshopt,
  prune,
  quantize,
  reorder,
  simplify,
  weld,
} from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const MAX_BYTES = 3 * 1024 * 1024;
/** Same as in packages/web/src/scene/atlas.ts. */
const ATLAS_SIZE = 64;

/** Files whose parts move on their own: each keeps its node, named after the part. */
const NAMED = ['parts.glb'];

const root = path.join(import.meta.dirname, '..');
const sources = path.join(root, 'assets/src');
const output = path.join(root, 'packages/web/public/assets');
const slots = JSON.parse(readFileSync(path.join(root, 'packages/web/src/scene/atlas.json')));
const { check } = parseArgs({ options: { check: { type: 'boolean', default: false } } }).values;

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** COLOR_0 is shade baked in Blender (ambient occlusion): white where nothing is baked. */
const KEPT = ['POSITION', 'NORMAL', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0'];

/** Point every part at the atlas slot named like its material, then use one material for all. */
function useAtlas(name) {
  return (doc) => {
    const atlas = doc.createMaterial('atlas');
    const buffer = doc.getRoot().listBuffers()[0];
    const parts = doc.getRoot().listMeshes();
    const shaded = parts.some((m) => m.listPrimitives().some((p) => p.getAttribute('COLOR_0')));
    for (const mesh of parts) {
      for (const part of mesh.listPrimitives()) {
        const color = part.getMaterial()?.getName();
        const slot = slots.indexOf(color);
        if (slot < 0) throw new Error(`${name}: material "${color}" is not in atlas.json`);
        for (const semantic of part.listSemantics()) {
          if (!KEPT.includes(semantic)) part.setAttribute(semantic, null);
        }
        const count = part.getAttribute('POSITION').getCount();
        // Parts only join when they have the same attributes.
        if (shaded) part.setAttribute('COLOR_0', shade(doc, part.getAttribute('COLOR_0'), count));
        const uv = new Float32Array(count * 2);
        for (let i = 0; i < uv.length; i += 2) uv.set([(slot + 0.5) / ATLAS_SIZE, 0.5], i);
        const accessor = doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer);
        part.setAttribute('TEXCOORD_0', accessor).setMaterial(atlas);
      }
    }
  };
}

/** Shade as RGB bytes, whatever the export used. */
function shade(doc, from, count) {
  const rgb = new Uint8Array(count * 3).fill(255);
  for (let i = 0; from && i < count; i++) {
    const color = from.getElement(i, []);
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(Math.min(1, color[c]) * 255);
  }
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = doc.createAccessor().setType('VEC3').setArray(rgb).setNormalized(true);
  return accessor.setBuffer(buffer);
}

/** A model with bones keeps one mesh per part: the scene puts them together (scene/cook/model.ts). */
async function convertRigged(file, doc) {
  await doc.transform(
    useAtlas(file),
    (d) => {
      for (const mesh of d.getRoot().listMeshes()) {
        const [first, ...others] = mesh.listPrimitives();
        const whole = joinPrimitives([first, ...others]);
        for (const part of [first, ...others]) part.dispose();
        mesh.addPrimitive(whole);
      }
    },
    weld(),
    dedup(),
    prune({ keepAttributes: true, keepLeaves: true }),
    reorder({ encoder: MeshoptEncoder }),
    // Not the positions: their scale would have to go into the bones.
    quantize({ pattern: /^(NORMAL|COLOR|TEXCOORD|JOINTS|WEIGHTS)(_\d)?$/ }),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
}

async function convert(file) {
  const doc = await io.read(path.join(sources, file));
  const rigged = doc.getRoot().listSkins().length > 0;
  if (rigged) await convertRigged(file, doc);
  else await convertProp(file, doc);
  const triangles = doc
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]);
  const size = max.map((v, i) => (v - min[i]).toFixed(2)).join(' × ');
  return { bytes: Buffer.from(await io.writeBinary(doc)), triangles, size };
}

/** One mesh, one material. */
async function convertProp(file, doc) {
  const keepNamed = NAMED.includes(file);
  await doc.transform(
    useAtlas(file),
    flatten(),
    join({ keepNamed }),
    weld(),
    dedup(),
    // Drops the points nobody would miss: 2 mm off at most on the whole kitchen.
    simplify({ simplifier: MeshoptSimplifier, ratio: 0, error: 0.0001 }),
    // The atlas is not in the file, so its coordinates look unused.
    prune({ keepAttributes: true }),
    // Fine enough for a hair's breadth on a model as wide as the kitchen.
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16 }),
  );
  const parts = doc.getRoot().listMeshes();
  if (parts.length !== 1 && !keepNamed)
    throw new Error(`${file}: ${parts.length} meshes left, expected one`);
}

const problems = [];
const list = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);
mkdirSync(output, { recursive: true });

const models = list(sources).filter((f) => f.endsWith('.glb'));
for (const file of models) {
  const { bytes, triangles, size } = await convert(file);
  const target = path.join(output, file);
  if (!check) writeFileSync(target, bytes);
  else if (!existsSync(target) || !bytes.equals(readFileSync(target))) {
    problems.push(`${file} is out of date: run \`npm run assets\``);
  }
  console.log(`${file}: ${bytes.length} bytes, ${triangles} triangles, ${size} m`);
}

const credits = readFileSync(path.join(root, 'ASSETS.md'), 'utf8');
let total = 0;
for (const file of list(output)) {
  total += readFileSync(path.join(output, file)).length;
  if (file.endsWith('.glb') && !models.includes(file)) problems.push(`${file} has no source`);
  if (!credits.includes(`| \`${file}\``)) problems.push(`${file} has no row in ASSETS.md`);
}
if (total > MAX_BYTES) problems.push(`${total} bytes of assets, the limit is ${MAX_BYTES}`);
console.log(`total: ${total} of ${MAX_BYTES} bytes`);

for (const problem of problems) console.error(`error: ${problem}`);
process.exitCode = problems.length ? 1 : 0;
