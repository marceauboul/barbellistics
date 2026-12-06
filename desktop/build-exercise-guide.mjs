// One-time developer script: turns a local checkout of https://github.com/everkinetic/data
// (CC BY-SA 4.0) into the bundled exercise guide. Nothing is fetched by the app at runtime.
//
// Pinned to the commit the bundle was built from:
//   curl -L https://codeload.github.com/everkinetic/data/tar.gz/6f3ce86eb79b17e7bbaf588b7960149725bc8fc7 | tar xz -C /tmp
//   node desktop/build-exercise-guide.mjs /tmp/data-6f3ce86eb79b17e7bbaf588b7960149725bc8fc7
//
// Needs `cwebp` (brew install webp). Output: desktop/exercise-guide/{data.js,img/*.webp,LICENSE.md}.
// Only text fields and re-encoded WebP images are kept; the dataset's SVG files are never shipped.
import { readFile, writeFile, mkdir, rm, readdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

const source = process.argv[2];
if (!source) { console.error('Usage: node desktop/build-exercise-guide.mjs <everkinetic-data-checkout>'); process.exit(1); }
try { execFileSync('cwebp', ['-version'], { stdio: 'ignore' }); }
catch { console.error('cwebp not found. Install it with: brew install webp'); process.exit(1); }

const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'desktop/exercise-guide');
const exercisesDir = join(resolve(source), 'src/exercises');
await rm(target, { recursive: true, force: true });
await mkdir(join(target, 'img'), { recursive: true });

// Plain text only: no markup, no control characters, bounded length.
const clean = (value, max = 400) => String(value ?? '')
  .normalize('NFC')
  .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g, ' ')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[<>]/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max);
const list = (values, max, length) => (Array.isArray(values) ? values : []).map(v => clean(v, length)).filter(Boolean).slice(0, max);
const slug = value => /^[a-z0-9-]{1,120}$/.test(value) ? value : null;

// Width and height from a WebP header (lossy, lossless or extended).
function webpSize(bytes) {
  const chunk = bytes.subarray(12, 16).toString();
  if (chunk === 'VP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === 'VP8 ') return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') { const bits = bytes.readUInt32LE(21); return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)]; }
  throw new Error(`Unknown WebP chunk ${chunk}`);
}

const COMMIT = '6f3ce86eb79b17e7bbaf588b7960149725bc8fc7';
const fail = message => { throw new Error(`Exercise guide build stopped: ${message}`); };
const exercises = [];
for (const folder of (await readdir(exercisesDir)).sort()) {
  if (!/^\d{4}$/.test(folder)) continue;
  const dir = join(exercisesDir, folder);
  let raw;
  try { raw = JSON.parse(await readFile(join(dir, `${folder}.json`), 'utf8')); }
  catch (error) { console.warn(`Skipping ${folder}: ${error.message}`); continue; }
  const name = slug(raw.name);
  const title = clean(raw.title, 120);
  if (!name || !title) { console.warn(`Skipping ${folder}: missing name or title`); continue; }
  const primer = clean(raw.primer, 300);
  // Several entries repeat the primer as their first step.
  let steps = list(raw.steps, 20, 500).filter((step, i) => !(i === 0 && primer && step.replace(/\.$/, '') === primer.replace(/\.$/, '')));
  // Some entries put a "Tip" heading or "Note:" lines among the steps: move what follows to tips.
  const tips = list(raw.tips, 10, 400);
  const heading = steps.findIndex(step => /^(tips?|notes?)\s*:?$/i.test(step));
  if (heading >= 0) { tips.push(...steps.slice(heading + 1)); steps = steps.slice(0, heading); }
  steps = steps.filter(step => {
    const note = step.match(/^(?:tips?|notes?)\s*:\s*(.+)$/i);
    if (note) tips.push(note[1]);
    return !note && !/^repeat\.?$/i.test(step);
  });
  // Two positions of the movement. src/images-web has full, uncropped drawings (same size per
  // pair); the per-exercise relaxation/tension PNGs are tight crops that can cut off feet and
  // plates, so they are only the fallback. Neither set has a reliable start/end order.
  let frames = 0;
  const web = join(resolve(source), 'src/images-web');
  const exists = async file => { try { await stat(file); return true; } catch { return false; } };
  let pngs = [join(web, `${name}-1.png`), join(web, `${name}-2.png`)];
  if (!(await exists(pngs[0]) && await exists(pngs[1]))) pngs = [join(dir, `${folder}-relaxation.png`), join(dir, `${folder}-tension.png`)];
  for (const [i, png] of pngs.entries()) {
    if (!(await exists(png))) break;
    execFileSync('cwebp', ['-quiet', '-resize', '0', '360', '-q', '70', '-metadata', 'none', png, '-o', join(target, 'img', `${folder}-${i + 1}.webp`)], { stdio: ['ignore', 'ignore', 'ignore'] });
    frames = i + 1;
  }
  const sizes = [];
  for (let index = 1; index <= frames; index++) {
    const file = await readFile(join(target, 'img', `${folder}-${index}.webp`));
    if (file.subarray(0, 4).toString() !== 'RIFF' || file.subarray(8, 12).toString() !== 'WEBP') fail(`${folder}-${index} is not a WebP image`);
    if (file.length > 60000) fail(`${folder}-${index} is unexpectedly large (${file.length} bytes)`);
    sizes.push(webpSize(file));
  }
  // Crops of different shapes would jump in size when cross-faded: show those side by side.
  const side = frames === 2 && Math.abs(sizes[0][0] / sizes[0][1] - sizes[1][0] / sizes[1][1]) >= 0.25;
  exercises.push({
    id: folder, slug: name, title, primer, steps,
    tips: tips.slice(0, 10),
    primary: list(raw.primary, 8, 60),
    secondary: list(raw.secondary, 10, 60),
    equipment: list(raw.equipment, 6, 60),
    frames,
    ...(side ? { side: true } : {}),
  });
}

if (exercises.length < 200) fail(`only ${exercises.length} exercises read`);
// A few entries are listed twice under different ids: keep the first.
for (let i = exercises.length - 1; i >= 0; i--) if (exercises.findIndex(e => e.slug === exercises[i].slug) !== i) { console.warn(`Skipping duplicate ${exercises[i].id} (${exercises[i].slug})`); await rm(join(target, 'img', `${exercises[i].id}-1.webp`), { force: true }); await rm(join(target, 'img', `${exercises[i].id}-2.webp`), { force: true }); exercises.splice(i, 1); }
const text = JSON.stringify(exercises);
if (/javascript:|data:|https?:/i.test(text)) fail('exercise text contains a link');
const data = {
  source: 'Everkinetic',
  commit: COMMIT,
  license: 'CC BY-SA 4.0',
  changes: 'Text trimmed; drawings resized and converted to WebP.',
  exercises,
};
// JSON inside a script: escape what could end the script or break a JS string.
const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
await writeFile(join(target, 'data.js'), `// Generated by desktop/build-exercise-guide.mjs from Everkinetic (CC BY-SA 4.0). Do not edit.\nwindow.BarbellisticsExerciseGuideData = ${json};\n`);
await writeFile(join(target, 'LICENSE.md'), `# Exercise guide data

Exercise text and drawings: [Everkinetic](https://github.com/everkinetic/data), open data based on everkinetic.com by Greg Priday,
licensed under [Creative Commons Attribution-ShareAlike 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Built from commit ${COMMIT}.
Changes: text trimmed to plain text, drawings resized to 360 px and converted to WebP.
This adapted dataset (data.js and img/) is shared under the same license.
`);
const size = (await Promise.all((await readdir(join(target, 'img'))).map(f => stat(join(target, 'img', f))))).reduce((a, s) => a + s.size, 0);
console.log(`${exercises.length} exercises, ${exercises.filter(e => e.frames === 2).length} with two frames (${exercises.filter(e => e.side).length} side by side), images ${(size / 1e6).toFixed(1)} MB, data ${(json.length / 1e3).toFixed(0)} KB`);
