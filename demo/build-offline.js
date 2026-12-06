import { readFile, writeFile } from 'node:fs/promises';

const vendor = './vendor/three/';
const entry = 'anatrea-pins/demo';
const modules = [
  ['three', `${vendor}three.module.min.js`],
  ['three/addons/controls/OrbitControls.js', `${vendor}addons/controls/OrbitControls.js`],
  ['three/addons/utils/BufferGeometryUtils.js', `${vendor}addons/utils/BufferGeometryUtils.js`],
  ['three/addons/loaders/GLTFLoader.js', `${vendor}addons/loaders/GLTFLoader.js`, {
    '../utils/BufferGeometryUtils.js': 'three/addons/utils/BufferGeometryUtils.js'
  }],
  ['anatrea-pins/area-ranges', '../src/area-ranges.js'],
  ['anatrea-pins/practice','../src/practice.js'],
  ['anatrea-pins/practice-panel','./practice-panel.js', {'../src/index.js':'anatrea-pins/core'}],
  ['anatrea-pins/studio','./studio-light.js'],
  ['anatrea-pins/glass','./glass.js'],
  ['anatrea-pins/core', '../src/index.js', { './practice.js':'anatrea-pins/practice', './area-ranges.js': 'anatrea-pins/area-ranges' }],
  ['anatrea-pins/three-areas', '../src/three-areas.js', { './area-ranges.js': 'anatrea-pins/area-ranges' }],
  ['anatrea-pins/surface-winding', '../src/surface-winding.js'],
  ['anatrea-pins/three-parts', '../src/three-parts.js', { './surface-winding.js': 'anatrea-pins/surface-winding' }],
  ['anatrea-pins/three', '../src/three.js', {
    './three-marker.js': 'anatrea-pins/three-marker',
    './three-areas.js': 'anatrea-pins/three-areas',
    './surface-winding.js': 'anatrea-pins/surface-winding',
    './three-parts.js': 'anatrea-pins/three-parts'
  }],
  ['anatrea-pins/three-marker', '../src/three-marker.js'],
  ['anatrea-pins/bearing', './bearing.js', { '../src/three.js': 'anatrea-pins/three' }],
  ['anatrea-pins/samples', './samples.js', { './bearing.js': 'anatrea-pins/bearing' }],
  ['anatrea-pins/exam-view', './exam-view.js'],
  ['anatrea-pins/scene-tap', './scene-tap.js'],
  ['anatrea-pins/area-overlay', './area-overlay.js'],
  ['anatrea-pins/workflow', './workflow.js'],
  ['anatrea-pins/dynamic-labels', './dynamic-labels.js'],
  [entry, './app.js', {
    './practice-panel.js':'anatrea-pins/practice-panel', './studio-light.js':'anatrea-pins/studio',
    './dynamic-labels.js': 'anatrea-pins/dynamic-labels',
    '../src/index.js': 'anatrea-pins/core',
    '../src/three.js': 'anatrea-pins/three',
    './samples.js': 'anatrea-pins/samples',
    './exam-view.js': 'anatrea-pins/exam-view',
    './scene-tap.js': 'anatrea-pins/scene-tap',
    './area-overlay.js': 'anatrea-pins/area-overlay',
    './workflow.js': 'anatrea-pins/workflow'
  }]
];

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

function replaceRequired(source, pattern, replacement) {
  if (!source.match(pattern)) throw new Error(`The demo source no longer contains ${pattern}.`);
  return source.replace(pattern, () => replacement);
}

const entries = await Promise.all(modules.map(async ([id, path, aliases = {}]) => {
  let source = await read(path);
  for (const [from, to] of Object.entries(aliases)) {
    source = replaceRequired(source, `'${from}'`, `'${to}'`);
  }
  return [id, `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`];
}));

const [index, styles, projectLicense, threeLicense, sample, attribution] = await Promise.all([
  read('./index.html'), read('./styles.css'), read('../LICENSE'), read(`${vendor}LICENSE`),
  readFile(new URL('./models/knee-bones.glb', import.meta.url)), read('./models/ATTRIBUTION.md')
]);
const sampleModule = `export const sampleUrl = "data:model/gltf-binary;base64,${sample.toString('base64')}";`;
entries.push(['anatrea-pins/sample-data', `data:text/javascript;base64,${Buffer.from(sampleModule).toString('base64')}`]);
const map = JSON.stringify({ imports: Object.fromEntries(entries) });
let html = replaceRequired(index, /<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">${map}</script>`);
html = replaceRequired(html, '<link rel="stylesheet" href="./styles.css">', `<style>\n${styles}</style>`);
html = replaceRequired(html, '<script type="module" src="./app.js"></script>', `<script type="module">import '${entry}';</script>`);
const asset = path => readFile(new URL(path, import.meta.url));
const font = (await asset('./assets/fonts/InterVariable.woff2')).toString('base64');
html = replaceRequired(html, './assets/fonts/InterVariable.woff2', 'data:font/woff2;base64,' + font);
html = replaceRequired(html, '<link rel="stylesheet" href="./adaptive.css">', '<style>' + await read('./adaptive.css') + '</style>');
html = replaceRequired(html, '<script type="module" src="./glass.js"></script>', "<script type='module'>import 'anatrea-pins/glass';</script>");
const icons = (await read('./assets/icons/tools.svg')).replace('<svg ', '<svg style="display:none" aria-hidden="true" ');
html = html.replaceAll('./assets/icons/tools.svg#','#').replace('<body>', () => '<body>' + icons);
html = replaceRequired(html,'href="../LICENSE"', 'href="data:text/plain;base64,' + Buffer.from(projectLicense).toString('base64') + '"');
const licenses = [await read('./assets/fonts/OFL.txt'), await read('./assets/icons/LICENSE')];
html = replaceRequired(html, '</body>', '<!--' + licenses.join('\n').replaceAll('--','—') + '-->\n</body>');
html = replaceRequired(html, '</body>', `<!-- Anatrea Pins\n${projectLicense}\nThree.js\n${threeLicense}\n${attribution}-->\n</body>`);
await writeFile(new URL('../anatrea-pins-demo.html', import.meta.url), html.replace(/\r\n/g, '\n'));
