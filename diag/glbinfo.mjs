/* Print rig, clips, materials and texture sizes from a GLB, without three.js. */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const buf = readFileSync(file);
if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a glb');
let off = 12;
let json = null;
while (off < buf.length) {
  const len = buf.readUInt32LE(off);
  const type = buf.readUInt32LE(off + 4);
  if (type === 0x4e4f534a) json = JSON.parse(buf.subarray(off + 8, off + 8 + len).toString('utf8'));
  off += 8 + len + ((len % 4) ? 4 - (len % 4) : 0);
}

const j = json;
console.log('file', file, (buf.length / 1024 / 1024).toFixed(1), 'MB');
console.log('generator', j.asset?.generator);
console.log('meshes', j.meshes?.length, 'nodes', j.nodes?.length, 'skins', j.skins?.length);
for (const m of j.meshes ?? []) {
  let tris = 0, verts = 0;
  for (const p of m.primitives) {
    if (p.indices != null) tris += j.accessors[p.indices].count / 3;
    verts += j.accessors[p.attributes.POSITION].count;
  }
  const has = Object.keys(m.primitives[0].attributes).join(',');
  console.log(`  mesh "${m.name}" prims=${m.primitives.length} tris=${Math.round(tris)} verts=${verts} attrs=${has}`);
}
for (const s of j.skins ?? []) {
  console.log(`  skin "${s.name}" joints=${s.joints.length}`);
  console.log('    bones:', s.joints.map((i) => j.nodes[i].name).join(' '));
}
for (const a of j.animations ?? []) {
  let maxt = 0;
  for (const s of a.samplers) {
    const acc = j.accessors[s.input];
    if (acc.max) maxt = Math.max(maxt, acc.max[0]);
  }
  console.log(`  clip "${a.name}" channels=${a.channels.length} dur=${maxt.toFixed(2)}s`);
}
for (const m of j.materials ?? []) {
  const pbr = m.pbrMetallicRoughness ?? {};
  console.log(`  material "${m.name}" baseTex=${pbr.baseColorTexture?.index ?? '-'} mrTex=${pbr.metallicRoughnessTexture?.index ?? '-'} normalTex=${m.normalTexture?.index ?? '-'} baseColor=${JSON.stringify(pbr.baseColorFactor ?? null)}`);
}
for (const [i, im] of (j.images ?? []).entries()) {
  const bv = im.bufferView != null ? j.bufferViews[im.bufferView] : null;
  console.log(`  image[${i}] ${im.name ?? ''} ${im.mimeType} ${bv ? (bv.byteLength / 1024).toFixed(0) + ' KB' : im.uri}`);
}
