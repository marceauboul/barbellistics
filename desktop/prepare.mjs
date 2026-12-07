// Assemble the desktop UI from the shared vanilla app. No frontend bundler.
import { readFile, writeFile, mkdir, copyFile, rm, cp, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'desktop/ui');
await rm(target, { recursive: true, force: true });
await mkdir(join(target, 'js'), { recursive: true });
await mkdir(join(target, 'vendor'), { recursive: true });
for (const file of ['app.js', 'app.css', 'icon.svg', 'js/local-personalization.js', 'js/local-personalization.css', 'js/workout-model.js', 'js/workout-activity-data.js', 'js/workout-route.js', 'js/workout-route.css', 'js/workout-activity.js', 'js/workout-source-settings.js', 'js/local-ai.js', 'js/local-integrations.js', 'js/local-sync.js', 'js/local-sync-status.js', 'js/local-updates.js', 'js/local-effort.js', 'js/local-settings.js', 'js/local-exercise-aliases.js', 'js/local-records.js', 'js/local-races.js', 'js/local-races.css', 'js/local-exercise-guide.js', 'js/local-exercise-guide.css', 'js/local-edition.js', 'js/local-edition.css', 'js/local-overview.js', 'js/local-overview.css', 'js/local-muscle-illustrations.js', 'js/local-training-visuals.js', 'js/local-ai-tabs.js', 'js/local-training-visuals.css', 'js/local-year-review.js', 'js/local-year-review.css', 'js/local-design-system.css', 'js/local-select.js', 'js/local-benchmarks.js', 'js/local-sport-analysis.js', 'js/local-sports.js', 'js/local-sports.css', 'js/local-motion.js', 'js/local-motion.css']) {
  await copyFile(join(root, file), join(target, file));
}
await copyFile(join(root, 'public/logo-hd.png'), join(target, 'app-icon.png'));
let html = await readFile(join(root, 'app.html'), 'utf8');
const personalization = await readFile(join(root, 'desktop/personalization.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="js/local-edition.css">', '$&\n<link rel="stylesheet" href="js/local-personalization.css">');
html = html.replace('<script src="app.js"></script>', () => `${personalization}\n<script src="app.js"></script>\n<script src="js/local-personalization.js"></script>`);
html = html.replace('</head>', '<link rel="stylesheet" href="js/local-overview.css">\n</head>');
html = html.replace('<script src="js/local-edition.js"></script>', '<script src="js/local-edition.js"></script>\n<script src="js/local-overview.js"></script>');
html = html.replace('</head>', '<link rel="stylesheet" href="js/local-training-visuals.css">\n<link rel="stylesheet" href="js/local-races.css">\n<link rel="stylesheet" href="js/local-exercise-guide.css">\n<link rel="stylesheet" href="js/workout-route.css">\n<link rel="stylesheet" href="js/local-year-review.css">\n<link rel="stylesheet" href="js/local-sports.css">\n</head>');
html = html.replace('<script src="js/local-overview.js"></script>', '<script src="js/local-overview.js"></script>\n<script src="js/local-year-review.js"></script>\n<script src="js/local-muscle-illustrations.js"></script>\n<script src="js/local-training-visuals.js"></script>\n<script src="js/local-ai-tabs.js"></script>');
// The design system loads last: it owns type, controls and card chrome for every module.
html = html.replace('</head>', '<link rel="stylesheet" href="js/local-design-system.css">\n</head>');
// One dropdown list for every select (see js/local-select.js).
html = html.replace('</body>', '<script src="js/local-select.js"></script>\n</body>');
// KPI motion and the shared chart finish (see js/local-motion.js). It registers a Chart.js
// plugin, so it loads before the app draws its first chart, and its styles load last.
html = html.replace('</head>', '<link rel="stylesheet" href="js/local-motion.css">\n</head>');
html = html.replace('</body>', '<script src="js/local-motion.js"></script>\n</body>');
html = html.replace('<script src="js/workout-activity-data.js"></script>', '$&\n<script src="js/workout-route.js"></script>');
html = html.replace('<script src="js/local-edition.js"></script>', '<script src="js/local-sync.js"></script>\n<script src="js/local-sync-status.js"></script>\n<script src="js/local-effort.js"></script>\n<script src="js/local-races.js"></script>\n<script src="js/local-exercise-guide.js"></script>\n<script src="js/local-settings.js"></script>\n<script src="js/local-exercise-aliases.js"></script>\n<script src="js/local-benchmarks.js"></script>\n<script src="js/local-sport-analysis.js"></script>\n<script src="js/local-sports.js"></script>\n<script src="js/local-edition.js"></script>');
html = html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/chart\.js@4\.4\.0\/dist\/chart\.umd\.min\.js"[^>]*><\/script>/,
  '<script src="vendor/chart.umd.js"></script>');
html = html.replace(/<script src="https:[^"]*supabase[^\n]+\n/g, '')
  .replace(/<script src="owner\.js"><\/script>/, '')
  .replace(/<link rel="stylesheet" href="owner\.css">/, '')
  .replace(/<link[^>]+rel="(?:manifest|apple-touch-icon)"[^>]*>/g, '')
  .replace(/<meta[^>]+(?:property="og:|name="twitter:)[^>]*>/g, '');
if (/<script[^>]+src="https?:/i.test(html)) throw new Error('Desktop cannot load remote scripts.');
// Exercise guide (Everkinetic, CC BY-SA 4.0): data.js is loaded on first use, drawings by id.
for (const file of ['data.js', 'LICENSE.md', 'img']) await access(join(root, 'desktop/exercise-guide', file)).catch(() => { throw new Error(`desktop/exercise-guide/${file} is missing. Run desktop/build-exercise-guide.mjs.`); });
await cp(join(root, 'desktop/exercise-guide'), join(target, 'exercise-guide'), { recursive: true });
for (const tag of ['<script src="js/local-motion.js"></script>', '<link rel="stylesheet" href="js/local-motion.css">', '<script src="js/local-exercise-guide.js"></script>', '<link rel="stylesheet" href="js/local-exercise-guide.css">', '<script src="js/local-races.js"></script>'])
  if (!html.includes(tag)) throw new Error(`Desktop UI is missing ${tag}`);
await writeFile(join(target, 'app.html'), html);
const chartDirectory = resolve(require.resolve('chart.js'), '..');
await copyFile(join(chartDirectory, 'chart.umd.js'), join(target, 'vendor/chart.umd.js'));
await copyFile(join(chartDirectory, '../LICENSE.md'), join(target, 'vendor/CHART-JS-LICENSE.md'));
// Big Shoulders Display (OFL-1.1) for KPI numbers; bundled so the desktop app stays offline.
const fontDirectory = resolve(require.resolve('@fontsource/big-shoulders-display/package.json'), '..');
await mkdir(join(target, 'vendor/fonts'), { recursive: true });
await copyFile(join(fontDirectory, 'files/big-shoulders-display-latin-700-normal.woff2'), join(target, 'vendor/fonts/big-shoulders-display-700.woff2'));
await copyFile(join(fontDirectory, 'LICENSE'), join(target, 'vendor/fonts/BIG-SHOULDERS-DISPLAY-LICENSE.txt'));

// Bundle the same reference tables as migrations 008 + 012, without production access.
const reference = new DatabaseSync(':memory:');
reference.exec(`CREATE TABLE strength_standards(exercise TEXT,sex TEXT,weight_class INTEGER,p25 REAL,p50 REAL,p75 REAL,p100 REAL,UNIQUE(exercise,sex,weight_class));
  CREATE TABLE age_multipliers(sex TEXT,age_band TEXT,multiplier REAL,UNIQUE(sex,age_band));`);
for (const file of ['008_strength_standards.sql', '012_adjust_strength_standards.sql']) {
  const sql = (await readFile(join(root, 'supabase/migrations', file), 'utf8')).replace(/--[^\n]*/g, '');
  const statements = sql.match(/(?:INSERT INTO|UPDATE)\s+(?:strength_standards|age_multipliers)\b[^;]+;/g) || [];
  for (const statement of statements) reference.exec(statement);
}
const standards = {
  strength_standards: reference.prepare('SELECT * FROM strength_standards ORDER BY exercise,sex,weight_class').all(),
  age_multipliers: reference.prepare('SELECT * FROM age_multipliers ORDER BY sex,age_band').all(),
};
if (!standards.strength_standards.length || standards.age_multipliers.length !== 12) throw new Error('Missing reference data.');
await writeFile(join(target, 'standards.json'), JSON.stringify(standards));
reference.close();
console.log(`Desktop UI ready; ${standards.strength_standards.length} strength reference rows bundled.`);
