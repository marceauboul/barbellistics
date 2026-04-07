#!/usr/bin/env node
'use strict';

var fs = require('fs');
var path = require('path');

/* ── Load WODS object from wod-common.js ── */
var commonSrc = fs.readFileSync(path.join(__dirname, 'wod-common.js'), 'utf8');

// Extract just the WODS object and supporting functions we need
var WODS, MUSCLE_COLORS, MOVE_COLORS, PPL_COLORS, ENERGY_COLORS;
(function() {
  // We need Chart to not crash — stub it
  var Chart = function() {};
  // Execute only what we need via Function constructor
  var fn = new Function('Chart', commonSrc + '\nreturn { WODS: WODS, MUSCLE_COLORS: MUSCLE_COLORS, MOVE_COLORS: MOVE_COLORS, PPL_COLORS: PPL_COLORS, ENERGY_COLORS: ENERGY_COLORS, computeAnalytics: computeAnalytics, getExerciseVolume: getExerciseVolume, escapeHtml: escapeHtml };');
  var result = fn(Chart);
  WODS = result.WODS;
  MUSCLE_COLORS = result.MUSCLE_COLORS;
  MOVE_COLORS = result.MOVE_COLORS;
  PPL_COLORS = result.PPL_COLORS;
  ENERGY_COLORS = result.ENERGY_COLORS;
  var computeAnalytics = result.computeAnalytics;
  var getExerciseVolume = result.getExerciseVolume;
  // Attach to module scope
  global._computeAnalytics = computeAnalytics;
  global._getExerciseVolume = getExerciseVolume;
  global._escapeHtml = result.escapeHtml;
})();

var BASE_URL = 'https://www.barbellistics.com';
var DEFAULT_BW = 185;
var slugs = Object.keys(WODS);

function esc(s) {
  return global._escapeHtml(String(s));
}

function fmtNum(n) {
  return Math.round(n).toLocaleString('en-US');
}

/* ── GTM snippet ── */
var GTM_HEAD = '<!-- Google Tag Manager -->\n<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({\'gtm.start\':\nnew Date().getTime(),event:\'gtm.js\'});var f=d.getElementsByTagName(s)[0],\nj=d.createElement(s),dl=l!=\'dataLayer\'?\'&l=\'+l:\'\';j.async=true;j.src=\n\'https://www.googletagmanager.com/gtm.js?id=\'+i+dl;f.parentNode.insertBefore(j,f);\n})(window,document,\'script\',\'dataLayer\',\'GTM-T2GRKSDF\');</script>\n<!-- End Google Tag Manager -->';

var GTM_BODY = '<!-- Google Tag Manager (noscript) -->\n<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-T2GRKSDF"\nheight="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>\n<!-- End Google Tag Manager (noscript) -->';

/* ── Nav HTML ── */
function navHtml() {
  return '<nav class="nav">\n  <a href="/" class="nav-logo">Barbellistics</a>\n  <div class="nav-links">\n    <a href="/#features">Features</a>\n    <a href="/#audience">Athletes</a>\n    <a href="/#pricing">Pricing</a>\n    <a href="/wods/">WOD Analytics</a>\n    <a href="/#auth" class="nav-cta">Get Started</a>\n  </div>\n</nav>';
}

/* ── Footer HTML ── */
function footerHtml() {
  return '<footer class="footer">\n  &copy; 2026 Barbellistics. &nbsp;\n  <a href="/about.html">About</a>\n  <a href="/security.html">Privacy &amp; Security</a>\n  <a href="/terms-conditions.html">Terms</a>\n</footer>';
}

/* ── Generate individual WOD page ── */
function generateWodPage(w) {
  var a = global._computeAnalytics(w, DEFAULT_BW);
  var catLabel = w.category === 'hero' ? 'Hero WOD' : 'Girl WOD';
  var formatLabel = w.format.replace(/_/g, ' ').replace(/\b\w/g, function(c) { return c.toUpperCase(); });
  var modalityLabel = w.modality.map(function(m) {
    return m === 'W' ? 'Weightlifting' : m === 'G' ? 'Gymnastics' : 'Monostructural';
  }).join(' + ');
  var metaDesc = w.name + ' WOD breakdown: muscle group distribution, volume analysis (' + fmtNum(a.totalVolume) + ' lb), benchmark times, energy systems, and scaling tips. Free interactive charts.';

  var benchmarkRows = '';
  var levels = ['Beginner', 'Intermediate', 'Advanced', 'Elite'];
  for (var li = 0; li < levels.length; li++) {
    var lv = levels[li];
    var cls = 'level-' + lv.toLowerCase();
    benchmarkRows += '        <tr><td class="' + cls + '">' + esc(lv) + '</td><td>' + esc(w.benchmarks.men[lv]) + '</td><td>' + esc(w.benchmarks.women[lv]) + '</td></tr>\n';
  }

  var statsRow = '<div class="wod-stats-row">\n';
  statsRow += '  <div class="wod-stat"><div class="val">' + fmtNum(a.totalReps) + '</div><div class="label">Total Reps</div></div>\n';
  statsRow += '  <div class="wod-stat"><div class="val" id="statVolume">' + fmtNum(a.totalVolume) + ' lb</div><div class="label">Total Volume</div></div>\n';
  statsRow += '  <div class="wod-stat"><div class="val">' + a.exerciseCount + '</div><div class="label">Exercises</div></div>\n';
  statsRow += '  <div class="wod-stat"><div class="val">' + esc(w.estDuration) + '</div><div class="label">Est. Duration</div></div>\n';
  statsRow += '  <div class="wod-stat"><div class="val">' + w.difficulty + '/5</div><div class="label">Difficulty</div></div>\n';
  statsRow += '</div>';

  var equipHtml = '';
  if (w.equipment && w.equipment.length) {
    equipHtml = '<div class="wod-section"><h2>Equipment Needed</h2><ul class="equipment-list">';
    for (var ei = 0; ei < w.equipment.length; ei++) {
      equipHtml += '<li>' + esc(w.equipment[ei]) + '</li>';
    }
    equipHtml += '</ul></div>';
  }

  var storyHtml = '';
  if (w.story) {
    storyHtml = '<details class="wod-story" open><summary>Hero Story</summary><p>' + esc(w.story) + '</p></details>';
  }

  var similarHtml = '<div class="wod-section"><h2>Similar WODs</h2><div class="similar-grid">';
  for (var si = 0; si < w.similar.length; si++) {
    var sSlug = w.similar[si];
    var sWod = WODS[sSlug];
    if (!sWod) continue;
    var sCat = sWod.category === 'hero' ? 'Hero WOD' : 'Girl WOD';
    similarHtml += '<a href="/wods/' + sSlug + '/" class="similar-card"><h3>' + esc(sWod.name) + '</h3><p>' + esc(sCat) + ' &middot; ' + esc(sWod.format.replace(/_/g, ' ')) + '</p></a>';
  }
  similarHtml += '</div></div>';

  var exerciseListJsonLd = [];
  for (var xi = 0; xi < w.exercises.length; xi++) {
    exerciseListJsonLd.push('{"@type":"ExerciseAction","name":"' + w.exercises[xi].name.replace(/"/g, '\\"') + '","repetitions":' + w.exercises[xi].reps + '}');
  }

  var jsonLd = '<script type="application/ld+json">\n[\n{\n  "@context": "https://schema.org",\n  "@type": "ExercisePlan",\n  "name": "' + w.name + ' WOD",\n  "description": "' + metaDesc.replace(/"/g, '\\"') + '",\n  "exerciseType": "CrossFit",\n  "activityDuration": "' + w.estDuration + '",\n  "workload": [' + exerciseListJsonLd.join(',') + ']\n},\n{\n  "@context": "https://schema.org",\n  "@type": "BreadcrumbList",\n  "itemListElement": [\n    {"@type": "ListItem", "position": 1, "name": "Home", "item": "' + BASE_URL + '/"},\n    {"@type": "ListItem", "position": 2, "name": "WOD Analytics", "item": "' + BASE_URL + '/wods/"},\n    {"@type": "ListItem", "position": 3, "name": "' + w.name + '"}\n  ]\n}\n]\n</script>';

  var chartCards = '';
  // Radar
  chartCards += '<div class="chart-card"><h3>WOD Profile</h3><div class="chart-wrap radar"><canvas id="radarChart"></canvas></div><p class="chart-desc">' + esc(global._escapeHtml ? '' : '') + CHART_DESCRIPTIONS_SAFE.radar + '</p></div>\n';
  // Gauge
  chartCards += '<div class="chart-card"><h3>Difficulty</h3><div class="gauge-container" id="gaugeContainer"></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.gauge + '</p></div>\n';
  // Timeline
  chartCards += '<div class="chart-card"><h3>Round Timeline</h3><div id="timelineContainer"></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.timeline + '</p></div>\n';
  // Muscle
  chartCards += '<div class="chart-card"><h3>Muscle Distribution</h3><div class="chart-wrap doughnut"><canvas id="muscleChart"></canvas></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.muscle + '</p></div>\n';
  // Modality
  chartCards += '<div class="chart-card"><h3>Modality Breakdown</h3><div class="chart-wrap doughnut"><canvas id="moveChart"></canvas></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.modality + '</p></div>\n';
  // Volume
  chartCards += '<div class="chart-card"><h3>Volume by Exercise</h3><div class="chart-wrap"><canvas id="volChart"></canvas></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.volume + '</p></div>\n';
  // PPL
  chartCards += '<div class="chart-card"><h3>Push / Pull / Legs</h3><div class="chart-wrap doughnut"><canvas id="pplChart"></canvas></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.ppl + '</p></div>\n';
  // Energy
  chartCards += '<div class="chart-card"><h3>Energy Systems</h3><div class="chart-wrap doughnut"><canvas id="energyChart"></canvas></div><p class="chart-desc">' + CHART_DESCRIPTIONS_SAFE.energy + '</p></div>\n';

  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' + GTM_HEAD + '\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>' + esc(w.name) + ' WOD Analysis: Muscles, Volume &amp; Benchmark Times -Barbellistics</title>\n<meta name="description" content="' + esc(metaDesc) + '">\n<link rel="canonical" href="' + BASE_URL + '/wods/' + w.slug + '/">\n<meta property="og:type" content="article">\n<meta property="og:url" content="' + BASE_URL + '/wods/' + w.slug + '/">\n<meta property="og:title" content="' + esc(w.name) + ' WOD Analysis -Barbellistics">\n<meta property="og:description" content="' + esc(metaDesc) + '">\n<meta property="og:image" content="' + BASE_URL + '/public/screenshots/maindashboard.png">\n<meta property="og:site_name" content="Barbellistics">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="' + esc(w.name) + ' WOD Analysis -Barbellistics">\n<meta name="twitter:description" content="' + esc(metaDesc) + '">\n<meta name="twitter:image" content="' + BASE_URL + '/public/screenshots/maindashboard.png">\n<meta name="theme-color" content="#dd6b20">\n<link rel="icon" href="/icon.svg" type="image/svg+xml">\n<link rel="stylesheet" href="/wods/wod-common.css">\n' + jsonLd + '\n</head>\n<body>\n' + GTM_BODY + '\n\n' + navHtml() + '\n\n<!-- Hero -->\n<section class="wod-hero">\n  <h1><span>' + esc(w.name) + '</span> WOD Analysis</h1>\n  <p class="wod-hero-sub">' + esc(w.subtitle) + '</p>\n  <div class="bw-input-wrap">\n    <label for="bwInput">Your Bodyweight</label>\n    <input type="number" id="bwInput" value="185" min="50" max="500" inputmode="numeric">\n    <span class="bw-unit">lb</span>\n  </div>\n</section>\n\n<!-- Breadcrumb -->\n<div class="breadcrumb">\n  <a href="/">Home</a><span>/</span><a href="/wods/">WOD Analytics</a><span>/</span>' + esc(w.name) + '\n</div>\n\n<div class="wod-content">\n\n  <!-- Badges -->\n  <div class="wod-section">\n    <div class="wod-badges">\n      <span class="wod-badge ' + w.category + '">' + esc(catLabel) + '</span>\n      <span class="wod-badge format">' + esc(formatLabel) + '</span>\n      <span class="wod-badge modality">' + esc(modalityLabel) + '</span>\n    </div>\n\n    <!-- Rx -->\n    <div class="wod-rx">' + esc(w.rx) + '</div>\n\n    ' + storyHtml + '\n\n    <!-- Stats -->\n    ' + statsRow + '\n  </div>\n\n  <!-- Benchmark Times -->\n  <div class="wod-section">\n    <h2>Benchmark Times</h2>\n    <table class="benchmark-table">\n      <thead><tr><th>Level</th><th>Men</th><th>Women</th></tr></thead>\n      <tbody>\n' + benchmarkRows + '      </tbody>\n    </table>\n  </div>\n\n  <!-- Charts -->\n  <div class="wod-section">\n    <h2>Analytics</h2>\n    <div class="charts-grid">\n' + chartCards + '    </div>\n  </div>\n\n  <!-- About -->\n  <div class="wod-section">\n    <h2>About ' + esc(w.name) + '</h2>\n    <div class="wod-about">' + w.about + '</div>\n  </div>\n\n  ' + equipHtml + '\n\n  ' + similarHtml + '\n\n</div>\n\n<!-- CTA -->\n<section class="wod-cta">\n  <h2>Track Your ' + esc(w.name) + ' Progress</h2>\n  <p>Connect your lifting app and see how your performance changes over time with detailed analytics.</p>\n  <a href="/#auth" class="btn-primary">Get Started Free</a>\n</section>\n\n' + footerHtml() + '\n\n<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js" crossorigin="anonymous"><\/script>\n<script src="/wods/wod-common.js"><\/script>\n<script>initWodPage(\'' + w.slug + '\');<\/script>\n</body>\n</html>\n';
}

/* ── Escape chart descriptions for static HTML (they contain special chars) ── */
var CHART_DESCRIPTIONS_SAFE = {};
(function() {
  // Read from the evaluated source
  var fn2 = new Function(commonSrc + '\nreturn CHART_DESCRIPTIONS;');
  var descs = fn2();
  var keys = Object.keys(descs);
  for (var i = 0; i < keys.length; i++) {
    // These are safe to embed in HTML — they only contain unicode, no user input
    CHART_DESCRIPTIONS_SAFE[keys[i]] = descs[keys[i]]
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
})();

/* ── Generate Hub Page ── */
function generateHubPage() {
  var girlWods = [];
  var heroWods = [];
  for (var i = 0; i < slugs.length; i++) {
    var w = WODS[slugs[i]];
    if (w.category === 'girl') girlWods.push(w);
    else heroWods.push(w);
  }

  function cardGrid(wods) {
    var html = '<div class="hub-grid">\n';
    for (var i = 0; i < wods.length; i++) {
      var w = wods[i];
      var fmt = w.format.replace(/_/g, ' ').replace(/\b\w/g, function(c) { return c.toUpperCase(); });
      html += '  <a href="/wods/' + w.slug + '/" class="hub-card">\n    <h3>' + esc(w.name) + '</h3>\n    <div class="hub-card-format">' + esc(fmt) + ' &middot; Difficulty ' + w.difficulty + '/5</div>\n    <p>' + esc(w.subtitle) + '</p>\n  </a>\n';
    }
    html += '</div>';
    return html;
  }

  var itemListElements = '';
  for (var j = 0; j < slugs.length; j++) {
    var sw = WODS[slugs[j]];
    if (j > 0) itemListElements += ',\n';
    itemListElements += '    {"@type":"ListItem","position":' + (j + 1) + ',"name":"' + sw.name + ' WOD","url":"' + BASE_URL + '/wods/' + sw.slug + '/"}';
  }

  var jsonLd = '<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "ItemList",\n  "name": "CrossFit Benchmark WOD Analytics",\n  "numberOfItems": ' + slugs.length + ',\n  "itemListElement": [\n' + itemListElements + '\n  ]\n}\n</script>';

  var metaDesc = 'Interactive analytics for ' + slugs.length + ' CrossFit benchmark WODs. Explore muscle distribution, volume, energy systems, and benchmark times for Hero and Girl WODs.';

  return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' + GTM_HEAD + '\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>CrossFit WOD Analytics: Hero &amp; Girl WODs Breakdown -Barbellistics</title>\n<meta name="description" content="' + esc(metaDesc) + '">\n<link rel="canonical" href="' + BASE_URL + '/wods/">\n<meta property="og:type" content="website">\n<meta property="og:url" content="' + BASE_URL + '/wods/">\n<meta property="og:title" content="CrossFit WOD Analytics -Barbellistics">\n<meta property="og:description" content="' + esc(metaDesc) + '">\n<meta property="og:image" content="' + BASE_URL + '/public/screenshots/maindashboard.png">\n<meta property="og:site_name" content="Barbellistics">\n<meta name="twitter:card" content="summary_large_image">\n<meta name="twitter:title" content="CrossFit WOD Analytics -Barbellistics">\n<meta name="twitter:description" content="' + esc(metaDesc) + '">\n<meta name="twitter:image" content="' + BASE_URL + '/public/screenshots/maindashboard.png">\n<meta name="theme-color" content="#dd6b20">\n<link rel="icon" href="/icon.svg" type="image/svg+xml">\n<link rel="stylesheet" href="/wods/wod-common.css">\n' + jsonLd + '\n</head>\n<body>\n' + GTM_BODY + '\n\n' + navHtml() + '\n\n<section class="wod-hero">\n  <h1><span>WOD</span> Analytics</h1>\n  <p class="wod-hero-sub">Interactive breakdowns of CrossFit benchmark workouts. Explore muscle distribution, volume, energy systems, and benchmark times.</p>\n</section>\n\n<div class="hub-intro">\n  <p>Benchmark WODs are the measuring stick of CrossFit fitness. Whether you are chasing a sub-3:00 Fran or grinding through Murph on Memorial Day, understanding the demands of each workout helps you train smarter and perform better. Select a WOD below to explore its full analytics breakdown.</p>\n</div>\n\n<div class="hub-section">\n  <h2>Girl WODs</h2>\n  ' + cardGrid(girlWods) + '\n</div>\n\n<div class="hub-section">\n  <h2>Hero WODs</h2>\n  ' + cardGrid(heroWods) + '\n</div>\n\n<section class="wod-cta">\n  <h2>Track Your WOD Times</h2>\n  <p>Connect your lifting app and automatically log benchmark WOD results with detailed performance analytics.</p>\n  <a href="/#auth" class="btn-primary">Get Started Free</a>\n</section>\n\n' + footerHtml() + '\n\n</body>\n</html>\n';
}

/* ── Generate sitemap.xml ── */
function generateSitemap() {
  var today = new Date().toISOString().slice(0, 10);
  var urls = [
    { loc: '/', priority: '1.0', changefreq: 'weekly' },
    { loc: '/app.html', priority: '0.8', changefreq: 'weekly' },
    { loc: '/about.html', priority: '0.5', changefreq: 'monthly' },
    { loc: '/security.html', priority: '0.4', changefreq: 'monthly' },
    { loc: '/terms-conditions.html', priority: '0.3', changefreq: 'monthly' },
    { loc: '/wods/', priority: '0.8', changefreq: 'weekly' }
  ];
  for (var i = 0; i < slugs.length; i++) {
    urls.push({ loc: '/wods/' + slugs[i] + '/', priority: '0.7', changefreq: 'monthly' });
  }
  var xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (var j = 0; j < urls.length; j++) {
    var u = urls[j];
    xml += '  <url>\n    <loc>' + BASE_URL + u.loc + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>' + u.changefreq + '</changefreq>\n    <priority>' + u.priority + '</priority>\n  </url>\n';
  }
  xml += '</urlset>\n';
  return xml;
}

/* ── Generate robots.txt ── */
function generateRobots() {
  return 'User-agent: *\nAllow: /\n\nSitemap: ' + BASE_URL + '/sitemap.xml\n';
}

/* ── Main ── */
(function main() {
  var projectRoot = path.resolve(__dirname, '..');
  var wodsDir = __dirname;

  // Generate individual WOD pages
  for (var i = 0; i < slugs.length; i++) {
    var w = WODS[slugs[i]];
    var dir = path.join(wodsDir, w.slug);
    fs.mkdirSync(dir, { recursive: true });
    var html = generateWodPage(w);
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf8');
    console.log('  Generated /wods/' + w.slug + '/index.html');
  }

  // Generate hub page
  var hubHtml = generateHubPage();
  fs.writeFileSync(path.join(wodsDir, 'index.html'), hubHtml, 'utf8');
  console.log('  Generated /wods/index.html');

  // Generate sitemap.xml
  var sitemapXml = generateSitemap();
  fs.writeFileSync(path.join(projectRoot, 'sitemap.xml'), sitemapXml, 'utf8');
  console.log('  Generated /sitemap.xml');

  // Generate robots.txt
  var robotsTxt = generateRobots();
  fs.writeFileSync(path.join(projectRoot, 'robots.txt'), robotsTxt, 'utf8');
  console.log('  Generated /robots.txt');

  console.log('\nDone! Generated ' + slugs.length + ' WOD pages + hub + sitemap + robots.');
})();
