// Turns the models in assets/src into what the kitchen loads: npm run assets.
// Each part takes its colour from the palette: name its material after a colour in
// packages/web/src/scene/atlas.json. Output has one mesh, one material and no texture.
// `--check` writes nothing. It fails when the output is not what the sources give, when a file has
// no row in ASSETS.md, or when the assets are too big (ADR-018). CI runs it.
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, flatten, getBounds, join, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

const MAX_BYTES = 3 * 1024 * 1024;
/** Same as in packages/web/src/scene/atlas.ts. */
const ATLAS_SIZE = 64;

const root = path.join(import.meta.dirname, '..');
const sources = path.join(root, 'assets/src');
const output = path.join(root, 'packages/web/public/assets');
const slots = JSON.parse(readFileSync(path.join(root, 'packages/web/src/scene/atlas.json')));
const { check } = parseArgs({ options: { check: { type: 'boolean', default: false } } }).values;

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Point every part at the atlas slot named like its material, then use one material for all. */
function useAtlas(name) {
  return (doc) => {
    const atlas = doc.createMaterial('atlas');
    const buffer = doc.getRoot().listBuffers()[0];
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const part of mesh.listPrimitives()) {
        const color = part.getMaterial()?.getName();
        const slot = slots.indexOf(color);
        if (slot < 0) throw new Error(`${name}: material "${color}" is not in atlas.json`);
        for (const semantic of part.listSemantics()) {
          if (semantic !== 'POSITION' && semantic !== 'NORMAL') part.setAttribute(semantic, null);
        }
        const uv = new Float32Array(part.getAttribute('POSITION').getCount() * 2);
        for (let i = 0; i < uv.length; i += 2) uv.set([(slot + 0.5) / ATLAS_SIZE, 0.5], i);
        const accessor = doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer);
        part.setAttribute('TEXCOORD_0', accessor).setMaterial(atlas);
      }
    }
  };
}

async function convert(file) {
  const doc = await io.read(path.join(sources, file));
  await doc.transform(
    useAtlas(file),
    flatten(),
    join(),
    weld(),
    dedup(),
    // The atlas is not in the file, so its coordinates look unused.
    prune({ keepAttributes: true }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const parts = doc.getRoot().listMeshes();
  if (parts.length !== 1) throw new Error(`${file}: ${parts.length} meshes left, expected one`);
  const triangles =
    parts[0].listPrimitives().reduce((n, p) => n + p.getIndices().getCount(), 0) / 3;
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]);
  const size = max.map((v, i) => (v - min[i]).toFixed(2)).join(' × ');
  return { bytes: Buffer.from(await io.writeBinary(doc)), triangles, size };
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
