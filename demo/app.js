import { lightStudio } from './studio-light.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createMarkerTemplate, createThreeSurface } from '../src/three.js';
import { createExam, createProject, editAreaRanges, findAreaPin, normalizeAnswer, parseProject, removePin, serializeProject, upsertPin } from '../src/index.js';
import { createAreaOverlay, defaultAreaColor } from './area-overlay.js';
import { loadSample, samplePartNames, sampleTitles } from './samples.js';
import { revealExamPin } from './exam-view.js';
import { configureNavigation, createSceneTap } from './scene-tap.js';
import { connectWorkflow } from './workflow.js';
import { createDynamicLabels } from './dynamic-labels.js';

import { attachPracticePanel } from './practice-panel.js';

const $ = id => document.getElementById(id);
let language = 'en';
const practicePanel = $('practice-history');
const practice = attachPracticePanel(practicePanel);
let attemptInfo;
const t = (sk, en) => language === 'en' ? en : sk;
const viewport = $('scene');
const scene = new THREE.Scene();
const appearance = matchMedia('(prefers-color-scheme: dark)');
function setStudioLight() {
  scene.background = new THREE.Color(appearance.matches ? '#25282b' : '#c9ccce');
}
appearance.addEventListener('change', setStudioLight);
setStudioLight();
const renderer = initializeRenderer();
lightStudio(scene, renderer);
const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 120);
const controls = new OrbitControls(camera, renderer.domElement);
const callouts = createDynamicLabels($('pin-label-layer'), $('view-frame'));
controls.addEventListener('change', callouts.invalidate);
controls.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches;
controls.minDistance = 0.35;
controls.maxDistance = 16;
scene.add(new THREE.HemisphereLight('#ffffff', '#b6bac0', 2));
const keyLight = new THREE.DirectionalLight('#ffffff', 2);
keyLight.position.set(2, 4, 5);
scene.add(keyLight);

const modelLayer = new THREE.Group();
const markers = new THREE.Group();
const areaOverlay = createAreaOverlay(scene);
const contactRing = new THREE.RingGeometry(0.66, 1, 24).rotateX(-Math.PI / 2);
const ringMaterial = new THREE.MeshBasicMaterial({ color: '#ff8299', side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
const pinHead = new THREE.SphereGeometry(1, 20, 14);
const pinShaft = new THREE.ConeGeometry(1, 1, 14).rotateZ(Math.PI);
const pinMaterial = new THREE.MeshStandardMaterial({ color: '#ff383c', emissive: '#590915', emissiveIntensity: 0.35, roughness: 0.3 });
const selectedMaterial = new THREE.MeshStandardMaterial({ color: '#ff4245', emissive: '#590915', emissiveIntensity: 0.35, roughness: 0.3 });
const steel = new THREE.MeshStandardMaterial({ color: '#c7ced5', metalness: 0.3, roughness: 0.32 });
const partTint = new THREE.Color('#0088ff');
const overlayHead = selectedMaterial.clone();
const overlayShaft = steel.clone();
for (const material of [overlayHead, overlayShaft]) {
  material.depthTest = false;
  material.depthWrite = false;
}
const up = new THREE.Vector3(0, 1, 0);
const separationCenter = new THREE.Vector3();
const modelBounds = new THREE.Box3();
const modelSphere = new THREE.Sphere();
const displayExtent = 2;
const shaftLength = displayExtent * 0.061;
scene.add(modelLayer, markers);

let surface;
let project;
let customMarker;
let draft;
let painting = false;
let stroke = null;
let undoArea = [], redoArea = [];
const savedAreaHistory = new Map();
let placing = false;
let exam;
let activeQuestion;
let reviewedPinId = null;
let busy = false;
let activeModelChoice;
let homeDirection = new THREE.Vector3();
const recentProjects = new Map();
const pinHistory = new Map();
const selectedStructures = new Set();
const movingParts = new Set();
let detectedParts = [];
let visibleStructures = null;
let selectedPartAnchor = null;
let highlightedPart = null;
let statusText = ['', ''];
let assembledRadius;
let separationScale = 1;
let editorView;
const compactLayout = window.matchMedia('(max-width: 760px)');
const showWorkflowStep = connectWorkflow($('workflow').querySelectorAll('[data-step]'), $);
const translations = [
  ['data-sk', 'textContent'],
  ['data-sk-placeholder', 'placeholder'],
  ['data-sk-label', 'aria-label']
].flatMap(([attribute, property]) => Array.from(document.querySelectorAll(`[${attribute}]`), element => {
  const english = property === 'textContent' ? element.textContent : element.getAttribute(property);
  return { element, property, slovak: element.getAttribute(attribute), english };
}));

function initializeRenderer() {
  try {
    const result = new THREE.WebGLRenderer({ antialias: true });
    result.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    viewport.append(result.domElement);
    return result;
  } catch {
    $('status').textContent = 'WebGL could not start. Try a browser with hardware acceleration enabled.';
    $('status').dataset.error = 'true';
    throw new Error('WebGL unavailable');
  }
}

function status(sk = '', en = sk, error = false) {
  statusText = [sk, en];
  $('status').textContent = t(...statusText);
  $('status').dataset.error = String(error);
}

$('language').onchange = () => {
  language = $('language').value;
  document.documentElement.lang = language;
  for (const { element, property, slovak, english } of translations) {
    const value = t(slovak, english);
    if (property === 'textContent') element.textContent = value;
    else element.setAttribute(property, value);
  }
  $('status').textContent = t(...statusText);
  practice.render();
  if (!project) return;
  if (sampleTitles[activeModelChoice]) $('model-name').textContent = t(...sampleTitles[activeModelChoice]);
  setPlacing(placing);
  if (draft) renderHistory();
  renderStructures();
  renderDetectedParts();
  if (exam) {
    const result = exam.results();
    renderExamFeedback();
    if (result) renderExamResults(result);
  } else {
    renderPins();
  }
};

function resize() {
  if (viewport.clientWidth && viewport.clientHeight) {
    const frame = $('view-frame').getBoundingClientRect();
    const canvas = viewport.getBoundingClientRect();
    if (!frame.width || !frame.height) return;
    renderer.setSize(canvas.width, canvas.height, false);
    renderer.setViewport(frame.left - canvas.left, canvas.bottom - frame.bottom, frame.width, frame.height);
    const nextAspect = frame.width / frame.height;
    if (project) {
      const fitRatio = Math.min(1, camera.aspect) / Math.min(1, nextAspect);
      camera.position.sub(controls.target).multiplyScalar(fitRatio).add(controls.target);
    }
    camera.aspect = nextAspect;
    camera.updateProjectionMatrix();
    callouts.invalidate();
  }
}

const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(viewport);
resizeObserver.observe($('view-frame'));
document.addEventListener('fullscreenchange', resize);
renderer.setAnimationLoop(time => {
  controls.update();
  if (exam) drawExam();
  callouts.update(surface, camera, time);
  renderer.render(scene, camera);
});

function disposeModel(group) {
  const resources = new Set();
  group.traverse(object => {
    if (!object.isMesh) return;
    resources.add(object.geometry);
    for (const material of [object.material].flat()) {
      resources.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture) resources.add(value);
      }
    }
  });
  for (const resource of resources) resource.dispose();
}

function setModel(model, modelId, title, viewDirection = new THREE.Vector3(0, 0, 1), explosionAxis, split = true) {
  const nextSurface = createThreeSurface(model, { explosionAxis });
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const extent = Math.max(size.x, size.y, size.z);
  if (!(extent > 0 && Number.isFinite(extent))) throw new Error('The model has no usable dimensions.');
  if (project) recentProjects.set(project.modelId, project);
  selectPart(null);
  areaOverlay.clear();
  surface?.setPartExplosion(0);
  disposeModel(modelLayer);
  modelLayer.clear();
  modelLayer.scale.setScalar(displayExtent / extent);
  modelLayer.position.copy(bounds.getCenter(new THREE.Vector3())).multiplyScalar(-displayExtent / extent);
  modelLayer.add(model);
  surface = nextSurface;
  selectedStructures.clear();
  visibleStructures = null;
  assembledRadius = modelBounds.setFromObject(modelLayer).getBoundingSphere(modelSphere).radius;
  separationCenter.copy(modelSphere.center);
  separationScale = 1;
  controls.maxDistance = 16;
  camera.far = 120;
  $('explosion').value = '0';
  $('explosion-direction').value = 'auto';
  $('split-parts').checked = split;
  $('explosion-value').textContent = '0%';
  resetMovingParts();
  $('structure-search').value = '';
  const existing = recentProjects.get(modelId);
  project = existing ?? createProject(modelId);
  $('model-name').textContent = title;
  resize();
  controls.target.set(0, 0, 0);
  homeDirection.copy(viewDirection);
  camera.position.copy(viewDirection).setLength(4 / Math.min(1, camera.aspect));
  controls.update();
  closeForm();
  renderStructures();
  renderSettings();
  return Boolean(existing);
}

async function openSample(which) {
  const { model, id, pins, explosionAxis } = await loadSample(which);
  const direction = which === 'bearing' ? new THREE.Vector3(2, 2.8, 4) : undefined;
  if (!setModel(model, id, t(...sampleTitles[which]), direction, explosionAxis, false)) {
    project = createProject(id, { pins, exam: { count: pins.length, secondsPerPin: 30 } });
  }
  activeModelChoice = which;
  renderPins();
  renderStructures();
  renderDetectedParts();
  renderSettings();
}

function renderPins() {
  $('mesh-total').textContent = surface.structures().length;
  $('pin-total').textContent = project.pins.length;
  const canTest = project.pins.some(pin => pin.inExam);
  $('empty-exam').hidden = canTest;
  $('exam-settings').querySelector('button').disabled = !canTest;
  const query = $('pin-search').value.trim().toLocaleLowerCase(language);
  const pins = project.pins.filter(pin => pin.id === draft?.id ||
    [pin.label, ...pin.answers].some(term => term.toLocaleLowerCase(language).includes(query)));
  const placeholder = query && !pins.length ? t('Žiadne výsledky', 'No results') : t('Vyber pin', 'Choose a pin');
  $('pin-picker').replaceChildren(option('', placeholder), ...pins.map(pin =>
    option(pin.id, pin.inExam ? pin.label : `${pin.label} ${t('(mimo testu)', '(excluded from test)')}`)
  ));
  $('pin-picker').value = pins.some(pin => pin.id === draft?.id) ? draft.id : '';
  renderEditorMarkers();
  renderPartSelection();
}

function option(value, label) {
  const item = document.createElement('option');
  item.value = value;
  item.textContent = label;
  return item;
}

function structureButtonState() {
  $('isolate-parts').disabled = selectedStructures.size === 0;
  $('hide-parts').disabled = selectedStructures.size === 0;
  $('restore-parts').disabled = visibleStructures === null && selectedStructures.size === 0;
}

function partNames(part) {
  return sampleTitles[activeModelChoice] && Object.hasOwn(samplePartNames, part.name)
    ? samplePartNames[part.name] : null;
}

function renderStructures() {
  const parts = surface.structures();
  const query = $('structure-search').value.trim().toLocaleLowerCase(language);
  $('structure-count').textContent = `${parts.filter(part => part.visible).length} / ${parts.length}`;
  const rows = [];
  for (const part of parts) {
    const names = partNames(part);
    const name = names ? t(...names) : (part.name || `${t('Časť', 'Part')} ${part.key}`);
    if (![name, ...(names ?? [])].some(term => term.toLocaleLowerCase(language).includes(query))) continue;
    const row = document.createElement('li');
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = selectedStructures.has(part.key);
    check.onchange = () => {
      if (check.checked) selectedStructures.add(part.key);
      else selectedStructures.delete(part.key);
      structureButtonState();
    };
    label.append(check, ` ${name}`);
    if (!part.visible) {
      const hidden = document.createElement('small');
      hidden.textContent = t(' (skrytá)', ' (hidden)');
      label.append(hidden);
    }
    row.append(label);
    rows.push(row);
  }
  if (!rows.length) {
    const empty = document.createElement('li');
    empty.textContent = t('Žiadne výsledky.', 'No results.');
    rows.push(empty);
  }
  $('structure-list').replaceChildren(...rows);
  structureButtonState();
}

function renderDetectedParts() {
  if (!surface) return;
  const rows = [];
  const countByMesh = new Map(), ordinal = new Map();
  for (const part of detectedParts) countByMesh.set(part.meshKey, (countByMesh.get(part.meshKey) ?? 0) + 1);
  for (const part of detectedParts) {
    const index = (ordinal.get(part.meshKey) ?? 0) + 1;
    ordinal.set(part.meshKey, index);
    const names = partNames(part);
    const name = names ? t(...names) : part.name || `${t('Časť', 'Part')} ${part.meshKey}`;
    const suffix = countByMesh.get(part.meshKey) > 1 ? ` · ${t('kus', 'piece')} ${index}` : '';
    const row = document.createElement('li'), label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = movingParts.has(part.key);
    check.onchange = () => {
      if (check.checked) movingParts.add(part.key);
      else movingParts.delete(part.key);
      applySeparation();
    };
    label.append(check, ` ${name}${suffix}`);
    row.append(label);
    rows.push(row);
  }
  $('detected-parts-count').textContent = detectedParts.length;
  $('detected-parts-list').replaceChildren(...rows);
}

function resetMovingParts() {
  detectedParts = surface.detectedParts({ split: $('split-parts').checked });
  movingParts.clear();
  for (const part of detectedParts) movingParts.add(part.key);
  $('separation-tools').hidden = Boolean(exam) || detectedParts.length < 2;
  renderDetectedParts();
}

function updateVisibility() {
  surface.setVisibleStructures(visibleStructures);
  if (selectedPartAnchor && !surface.structures().some(part => part.key === selectedPartAnchor.mesh && part.visible)) {
    selectPart(null);
  }
  renderStructures();
  renderPins();
}

function applySeparation() {
  const percentage = $('explosion').valueAsNumber;
  const amount = movingParts.size && detectedParts.length > 1 ? percentage / 100 : 0;
  highlightPart(null);
  areaOverlay.clear();
  surface.setPartExplosion(amount, {
    keys: movingParts,
    direction: $('explosion-direction').value,
    split: $('split-parts').checked
  });
  modelBounds.setFromObject(modelLayer).getBoundingSphere(modelSphere);
  const scale = modelSphere.radius / assembledRadius * (1 + amount * 0.2);
  camera.position.sub(controls.target).multiplyScalar(scale / separationScale);
  controls.target.sub(separationCenter).add(modelSphere.center);
  camera.position.add(controls.target);
  controls.maxDistance = 16 * scale;
  camera.far = 120 * scale;
  camera.updateProjectionMatrix();
  controls.update();
  separationCenter.copy(modelSphere.center);
  separationScale = scale;
  $('explosion-value').textContent = `${percentage}%`;
  renderEditorMarkers();
  renderPartSelection();
}

$('explosion').oninput = applySeparation;
$('explosion-direction').onchange = applySeparation;
$('split-parts').onchange = () => {
  resetMovingParts();
  applySeparation();
};
function resetExplosion() {
  selectPart(null);
  $('explosion').value = '0';
  $('explosion-direction').value = 'auto';
  resetMovingParts();
  applySeparation();
}
$('reset-explosion').onclick = resetExplosion;
$('structure-search').oninput = renderStructures;
$('isolate-parts').onclick = () => {
  if (!selectedStructures.size) return;
  visibleStructures = new Set(selectedStructures);
  updateVisibility();
};
$('hide-parts').onclick = () => {
  if (!selectedStructures.size) return;
  visibleStructures = new Set(surface.structures()
    .filter(part => part.visible && !selectedStructures.has(part.key))
    .map(part => part.key));
  updateVisibility();
};
$('restore-parts').onclick = () => {
  visibleStructures = null;
  selectedStructures.clear();
  updateVisibility();
};

function highlightPart(mesh) {
  if (mesh === (highlightedPart?.mesh ?? null)) return;
  if (highlightedPart) {
    const { mesh: previous, material, tinted } = highlightedPart;
    previous.material = material;
    for (const clone of tinted) clone.dispose();
    highlightedPart = null;
  }
  if (!mesh) return;
  const material = mesh.material;
  const tinted = [material].flat().map(source => {
    const clone = source.clone();
    clone.color?.lerp(partTint, 0.55);
    return clone;
  });
  mesh.material = Array.isArray(material) ? tinted : tinted[0];
  highlightedPart = { mesh, material, tinted };
}

function renderPartSelection() {
  const anchor = !exam && !placing && !draft?.area ? selectedPartAnchor : null;
  const area = findAreaPin(project?.pins ?? [], anchor);
  const hit = anchor ? surface.resolve(anchor) : null;
  highlightPart(area ? null : hit?.displayMesh ?? null);
  $('edit-area').hidden = !area;
  $('part-selection').hidden = !anchor;
  if (!anchor) {
    $('part-selection-name').textContent = '';
    return;
  }
  const split = $('split-parts').checked && hit.displayMesh !== hit.mesh;
  const key = split ? surface.detectedPartKey(anchor) : null;
  if (area) {
    $('part-selection-name').textContent = area.label;
    $('add-part-pin').hidden = true;
    return;
  }
  const labels = new Set(project.pins.filter(pin => !pin.area && pin.anchor.mesh === anchor.mesh &&
    (!key || surface.detectedPartKey(pin.anchor) === key)).map(pin => pin.label));
  $('part-selection-name').textContent = labels.size ? [...labels].join(' · ') : t('Diel bez pinu', 'Part without a pin');
  $('add-part-pin').hidden = labels.size > 0;
}

function selectPart(anchor) {
  selectedPartAnchor = anchor;
  renderPartSelection();
  if (project && !exam) renderEditorMarkers();
}

function renderEditorMarkers() {
  markers.clear();
  if (exam) { areaOverlay.clear(); callouts.set([]); return; }
  const visibleParts = new Set(surface.structures().filter(part => part.visible).map(part => part.key));
  const pins = project.pins.filter(pin => pin.id !== draft?.id);
  if (draft?.anchor) pins.push(draft);
  const areas = [];
  const labels = [];
  const numbering = $('dynamic-labels').checked ? new Map(project.pins.map((pin, i) => [pin.id, i + 1])) : null;
  for (const pin of pins) {
    if (!visibleParts.has(pin.anchor.mesh)) continue;
    if (pin.area?.triangleRanges.length) areas.push(pin);
    if (stroke && pin === draft) continue;
    addMarker(pin.anchor, pin === draft ? selectedMaterial : pinMaterial, steel, Boolean(pin.area));
    if (numbering) labels.push({ anchor: pin.anchor, number: numbering.get(pin.id) ?? project.pins.length + 1,
      label: pin === draft ? $('pin-label').value || t('Nový pin', 'New pin') : pin.label, active: pin === draft });
  }
  const active = draft?.area ? draft : findAreaPin(areas, selectedPartAnchor);
  areaOverlay.sync(surface, areas, active?.id, $('area-glow').checked);
  callouts.set(labels);
}

$('dynamic-labels').onchange = () => {
  const enabled = $('dynamic-labels').checked;
  $('viewport').classList.toggle('with-labels', enabled);
  $('pin-label-layer').hidden = !enabled;
  resize();
  if (project) renderEditorMarkers();
};
$('pin-label').addEventListener('input', () => {
  if ($('dynamic-labels').checked) renderEditorMarkers();
});

function addMarker(anchor, material, shaftMaterial = steel, area = false) {
  const { point, normal } = surface.resolve(anchor);
  const overlay = shaftMaterial === overlayShaft;
  const marker = new THREE.Group();
  marker.position.copy(point);
  marker.quaternion.setFromUnitVectors(up, normal);
  if (customMarker) {
    marker.add(customMarker.template.instantiate({ overlay }));
  } else {
    const head = new THREE.Mesh(pinHead, material);
    head.scale.setScalar(displayExtent * 0.011);
    head.position.y = shaftLength;
    const shaft = new THREE.Mesh(pinShaft, shaftMaterial);
    shaft.scale.set(displayExtent * 0.0015, shaftLength, displayExtent * 0.0015);
    shaft.position.y = shaftLength / 2;
    if (overlay) shaft.renderOrder = head.renderOrder = 1;
    marker.add(shaft, head);
  }
  if (area) {
    const ring = new THREE.Mesh(contactRing, ringMaterial);
    ring.scale.setScalar(displayExtent * .008);
    marker.add(ring);
  }
  markers.add(marker);
}

function setPlacing(value) {
  placing = value;
  viewport.classList.toggle('placing', value || painting);
  configureNavigation(controls, { placing, painting });
  $('place-pin').setAttribute('aria-pressed', String(value));
  $('place-pin').textContent = value ? t('Zrušiť umiestnenie', 'Cancel placement') : (draft?.anchor ?
    t('Presunúť na modeli', 'Move on model') : t('Umiestniť na model', 'Place on model'));
  $('save-pin').disabled = !draft?.anchor || value;
  $('placement-status').textContent = value ? t('Klikni alebo ťukni na povrch modelu.', 'Click or tap the model surface.') :
    (draft?.anchor ? t('Pred uložením skontroluj hrot pinu.', 'Check the pin tip before saving.') :
      (draft ? t('Umiestni pin na model.', 'Place the pin on the model.') :
        t('Vyber uložený pin alebo pridaj nový.', 'Choose a saved pin or add a new one.')));
  renderPartSelection();
  renderAreaControls();
}

function historyKey(id) {
  return JSON.stringify([project.modelId, id]);
}

function renderHistory() {
  const history = pinHistory.get(historyKey(draft.id)) ?? [];
  const selected = $('history-picker').value;
  $('pin-history').hidden = history.length === 0;
  $('history-picker').replaceChildren(...history.map((position, index) =>
    option(String(index), `${t('Poloha', 'Position')} ${history.length - index}`)
  ));
  if (selected && Number(selected) < history.length) $('history-picker').value = selected;
}

function openForm(pin, anchor = null, newArea = false) {
  stroke = null;
  undoArea.length = redoArea.length = 0;
  draft = pin ? { ...pin } : { id: crypto.randomUUID(), anchor };
  if (newArea) draft.area = { triangleRanges: [] };
  painting = newArea;
  if (draft.area) {
    $('area-color').value = draft.area.color ?? defaultAreaColor;
    selectedPartAnchor = null;
    $('area-tool').value = 'brush';
    const history = savedAreaHistory.get(historyKey(draft.id));
    if (history) {
      undoArea = history.undo.slice();
      redoArea = history.redo.slice();
    }
  }
  $('pin-form').hidden = false;
  $('pin-label').value = pin?.label ?? '';
  $('pin-answers').value = pin?.answers.join('\n') ?? '';
  $('pin-include').checked = pin?.inExam ?? true;
  $('delete-pin').hidden = !pin;
  $('pin-history').open = false;
  renderHistory();
  setPlacing(false);
  renderPins();
  if (newArea && compactLayout.matches) $('viewport').scrollIntoView({ block: 'start' });
  else $('pin-label').focus();
}

function closeForm() {
  painting = false;
  stroke = null;
  undoArea.length = redoArea.length = 0;
  draft = null;
  setPlacing(false);
  $('pin-form').hidden = true;
  renderPins();
}

$('new-pin').onclick = () => openForm();
$('new-area').onclick = () => openForm(null, null, true);
$('edit-area').onclick = () => {
  const pin = findAreaPin(project.pins, selectedPartAnchor);
  if (!pin) return;
  showWorkflowStep('pins-step', compactLayout.matches);
  $('pin-panel').hidden = false;
  $('reopen-editor').hidden = true;
  openForm(pin);
};
$('add-part-pin').onclick = () => {
  if (!selectedPartAnchor || placing || exam || busy) return;
  showWorkflowStep('pins-step', compactLayout.matches);
  $('pin-panel').hidden = false;
  $('reopen-editor').hidden = true;
  openForm(null, selectedPartAnchor);
};
$('cancel-pin').onclick = closeForm;
$('pin-search').oninput = renderPins;
$('pin-picker').onchange = () => {
  const pin = project.pins.find(item => item.id === $('pin-picker').value);
  if (pin) openForm(pin);
  else closeForm();
};
$('close-editor').onclick = () => {
  closeForm();
  resetExplosion();
  $('pin-panel').hidden = true;
  $('reopen-editor').hidden = false;
  $('reopen-editor').focus();
};
window.addEventListener('pagehide', () => {
  if (!surface) return;
  if (exam) selectPart(null);
  else resetExplosion();
});
$('reopen-editor').onclick = () => {
  $('pin-panel').hidden = false;
  $('reopen-editor').hidden = true;
  $('pin-search').focus();
};
$('restore-position').onclick = () => {
  draft.anchor = pinHistory.get(historyKey(draft.id))[Number($('history-picker').value)];
  setPlacing(false);
  renderPins();
};
$('place-pin').onclick = () => {
  setPlacing(!placing);
  if (placing && compactLayout.matches) $('viewport').scrollIntoView({ block: 'start' });
};
$('delete-pin').onclick = () => {
  const area = Boolean(draft.area);
  savedAreaHistory.delete(historyKey(draft.id));
  pinHistory.delete(historyKey(draft.id));
  project = removePin(project, draft.id);
  closeForm();
  if (area) status('Oblasť odstránená.', 'Area deleted.');
  else status('Pin odstránený.', 'Pin deleted.');
};
function renderAreaControls() {
  const area = Boolean(draft?.area);
  $('area-tools').hidden = !area;
  $('place-pin').hidden = area;
  $('area-navigation').hidden = !area;
  $('orbit-hint').hidden = painting;
  $('paint-hint').hidden = !painting;
  $('delete-pin').textContent = area ? t('Odstrániť oblasť', 'Delete area') : t('Odstrániť pin', 'Delete pin');
  if (!area) return;
  $('pin-history').hidden = true;
  $('save-pin').disabled = !draft.anchor || !draft.area.triangleRanges.length || Boolean(stroke);
  $('area-undo').disabled = !undoArea.length || Boolean(stroke);
  $('area-redo').disabled = !redoArea.length || Boolean(stroke);
  $('area-navigation').textContent = painting ? t('Otáčať model', 'Rotate model') : t('Maľovať oblasť', 'Paint area');
  $('placement-status').textContent = painting ? t('Maľuj na povrchu jedného dielu.', 'Paint on the surface of one mesh.') :
    t('Pre ďalší ťah zvoľ Maľovať oblasť pri modeli.', 'Choose Paint area beside the model to continue drawing.');
  const smooth = $('area-tool').value === 'smooth';
  $('radius-field').hidden = smooth;
  $('angle-field').hidden = !smooth;
  $('radius-field').querySelector('output').textContent = $('area-radius').value + '%';
  $('angle-field').querySelector('output').textContent = $('area-angle').value + '°';
  const count = draft.area.triangleRanges.reduce((sum, [lo, hi]) => sum + hi - lo + 1, 0);
  $('area-count').textContent = t('Vybrané trojuholníky', 'Selected triangles') + ' · ' + count;
}
function changePaintMode(value) {
  painting = value;
  setPlacing(false);
}
$('area-navigation').onclick = () => changePaintMode(!painting);
$('area-tool').onchange = () => changePaintMode(true);
$('area-radius').oninput = $('area-angle').oninput = renderAreaControls;
$('area-glow').onchange = renderEditorMarkers;
$('area-color').oninput = () => {
  if (!draft?.area) return;
  draft.area = { ...draft.area, color: $('area-color').value };
  renderEditorMarkers();
};
$('pins-step').addEventListener('toggle', () => {
  if (!$('pins-step').open && painting) {
    endStroke(true);
    changePaintMode(false);
  }
});
function areaState() { return { anchor: draft.anchor, area: draft.area }; }
function travelArea(from, to) {
  if (!from.length || stroke) return;
  to.push(areaState());
  const previous = from.pop();
  draft.anchor = previous.anchor;
  draft.area = { ...draft.area, triangleRanges: previous.area.triangleRanges };
  renderAreaControls();
  renderEditorMarkers();
}
$('area-undo').onclick = () => travelArea(undoArea, redoArea);
$('area-redo').onclick = () => travelArea(redoArea, undoArea);
function endStroke(cancel = false) {
  if (!stroke) return;
  const { before, reference } = stroke;
  stroke = null;
  try {
    if (cancel) Object.assign(draft, before);
    else if (draft.area !== before.area) {
      draft.anchor = draft.area.triangleRanges.length ?
        surface.areaTools(reference.mesh).anchor(draft.area.triangleRanges, reference) : null;
      undoArea.push(before);
      redoArea.length = 0;
    }
  } catch (error) {
    Object.assign(draft, before);
    status(error.message, error.message, true);
  }
  renderEditorMarkers();
  renderAreaControls();
}
function pickAt(clientX, clientY) {
  const rect = $('view-frame').getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
  return surface.pick(camera, {
    x: (clientX - rect.left) / rect.width * 2 - 1,
    y: 1 - (clientY - rect.top) / rect.height * 2
  });
}
function paintAt(x, y) {
  const hit = pickAt(x, y);
  if (!hit || (stroke.reference && stroke.reference.mesh !== hit.mesh)) return;
  const tool = $('area-tool').value;
  if (tool === 'erase' && !draft.anchor) return;
  const tools = surface.areaTools(hit.mesh);
  const footprint = tool === 'smooth' ? tools.smooth(hit, $('area-angle').valueAsNumber) :
    tools.brush(hit, displayExtent * $('area-radius').valueAsNumber / 100);
  const previous = draft.area.triangleRanges;
  const ranges = editAreaRanges(previous, footprint, { erase: tool === 'erase' });
  if (ranges.length === previous.length && ranges.every(([a, b], i) => a === previous[i][0] && b === previous[i][1])) return;
  stroke.reference ??= hit;
  draft.anchor ??= hit;
  draft.area = { ...draft.area, triangleRanges: ranges };
}
function paintMove(event) {
  if (stroke?.id !== event.pointerId) return;
  const { x, y } = stroke;
  const dx = event.clientX - x, dy = event.clientY - y;
  if (!dx && !dy) return;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5));
  const before = draft.area;
  if ($('area-tool').value !== 'smooth') {
    for (let i = 1; i <= steps; i++) paintAt(x + dx * i / steps, y + dy * i / steps);
  }
  stroke.x = event.clientX;
  stroke.y = event.clientY;
  if (draft.area !== before) {
    renderAreaControls();
    renderEditorMarkers();
  }
}
const sceneTap = createSceneTap();
// OrbitControls uses page coordinates for a pinch and client coordinates for
// its zoom cursor. Keep touch gestures centred on the model on a scrolled canvas.
renderer.domElement.addEventListener('pointerdown', event => {
  if (!painting && !placing) return;
  controls.enablePan = placing && event.pointerType === 'touch';
  controls.zoomToCursor = false;
}, { capture: true });
renderer.domElement.addEventListener('wheel', () => {
  controls.zoomToCursor = painting || placing;
}, { capture: true, passive: true });
renderer.domElement.addEventListener('pointerdown', event => {
  if (!painting) { sceneTap.down(event); return; }
  if (event.pointerType === 'touch' && !event.isPrimary) {
    // The first touch was a tentative brush stroke. Let OrbitControls keep
    // pointer capture and use both touches to rotate or zoom.
    if (stroke) endStroke(true);
    return;
  }
  if (!event.isPrimary || event.button !== 0 || busy || exam || stroke) return;
  stroke = { id: event.pointerId, x: event.clientX, y: event.clientY, before: areaState(), reference: draft.anchor };
  paintAt(event.clientX, event.clientY);
  renderAreaControls();
  renderEditorMarkers();
});
renderer.domElement.addEventListener('pointermove', event => {
  if (stroke) paintMove(event);
  else sceneTap.move(event);
});
for (const type of ['pointercancel', 'lostpointercapture']) renderer.domElement.addEventListener(type, event => {
  if (stroke?.id === event.pointerId) endStroke(true);
});
renderer.domElement.addEventListener('pointercancel', sceneTap.cancel);
renderer.domElement.addEventListener('lostpointercapture', sceneTap.cancel);
renderer.domElement.addEventListener('pointerup', event => {
  if (stroke?.id === event.pointerId) { paintMove(event); endStroke(); return; }
  if (!sceneTap.up(event) || exam || busy || !project) return;
  const anchor = pickAt(event.clientX, event.clientY);
  if (!placing) {
    selectPart(anchor);
    return;
  }
  if (!anchor) {
    status('Vyber viditeľný povrch modelu.', 'Choose a visible model surface.', true);
    return;
  }
  draft.anchor = anchor;
  setPlacing(false);
  showWorkflowStep('pins-step', compactLayout.matches);
  renderPins();
  status();
});
$('pin-form').onsubmit = event => {
  event.preventDefault();
  try {
    const previous = project.pins.find(pin => pin.id === draft.id);
    project = upsertPin(project, {
      ...draft,
      label: $('pin-label').value,
      answers: $('pin-answers').value.split(/\r?\n/).map(answer => answer.trim()).filter(Boolean),
      inExam: $('pin-include').checked
    });
    if (previous && !draft.area && previous.anchor !== draft.anchor) {
      const key = historyKey(draft.id);
      pinHistory.set(key, [previous.anchor, ...(pinHistory.get(key) ?? [])].slice(0, 10));
    }
    const area = Boolean(draft.area);
    if (area) savedAreaHistory.set(historyKey(draft.id), { undo: undoArea.slice(), redo: redoArea.slice() });
    closeForm();
    if (area) status('Oblasť uložená.', 'Area saved.');
    else status('Pin uložený. Polohy si môžeš stiahnuť ako JSON.', 'Pin saved. Download the positions as JSON.');
  } catch (error) {
    if (draft?.anchor) status(error.message, error.message, true);
    else status('Najprv umiestni pin na model.', 'Place the pin on the model first.', true);
  }
};

function renderSettings() {
  $('exam-count').value = project.exam.count;
  $('exam-time').value = project.exam.secondsPerPin;
}

function saveSettings() {
  project = createProject(project.modelId, {
    pins: project.pins,
    exam: { count: $('exam-count').valueAsNumber, secondsPerPin: $('exam-time').valueAsNumber }
  });
}

function answerOutcome(response) {
  if (response.timedOut) return ['timeout', t('Čas vypršal', 'Time expired')];
  if (response.correct) return ['correct', t('Správne', 'Correct')];
  return ['incorrect', t('Nesprávne', 'Incorrect')];
}

function renderExamFeedback() {
  const feedback = $('answer-feedback');
  const response = exam.lastResponse();
  if (!response) {
    feedback.textContent = '';
    delete feedback.dataset.outcome;
    return;
  }
  const [outcome, label] = answerOutcome(response);
  feedback.dataset.outcome = outcome;
  feedback.textContent = `Pin ${response.number} · ${label}`;
}

function focusExamAnchor(anchor) {
  surface.setVisibleStructures(null);
  const { point, normal } = surface.resolve(anchor);
  controls.target.copy(point).multiplyScalar(0.6);
  camera.position.copy(controls.target).addScaledVector(normal, 3.5 / Math.min(1, camera.aspect));
  controls.update();
  return revealExamPin(modelLayer, surface, anchor, camera);
}

function reviewPin(pin) {
  reviewedPinId = pin.id;
  const { overlay } = focusExamAnchor(pin.anchor);
  markers.clear();
  addMarker(pin.anchor, overlay ? overlayHead : selectedMaterial, overlay ? overlayShaft : steel, Boolean(pin.area));
  areaOverlay.sync(surface, pin.area ? [pin] : [], pin.id, $('area-glow').checked, overlay);
  callouts.set($('dynamic-labels').checked ? [{ anchor: pin.anchor, label: pin.label,
    number: exam.results().responses.findIndex(response => response.id === pin.id) + 1, active: true }] : []);
  for (const button of $('responses').querySelectorAll('[data-review-id]')) {
    button.setAttribute('aria-pressed', String(button.dataset.reviewId === pin.id));
  }
}

function renderExamResults(result) {
  $('answer-form').hidden = true;
  $('exam-results').hidden = false;
  $('score').textContent = `${t('Výsledok', 'Score')}: ${result.score} / ${result.total}`;
  const pins = new Map(project.pins.map(pin => [pin.id, pin]));
  let firstReview;
  $('responses').replaceChildren(...result.responses.map(response => {
    const item = document.createElement('li');
    const [outcome, label] = answerOutcome(response);
    item.dataset.outcome = outcome;
    const status = document.createElement('strong');
    status.className = 'result-status';
    status.textContent = label;
    const details = document.createElement('dl');
    const canonical = normalizeAnswer(response.label);
    const aliases = pins.get(response.id).answers.filter(value => normalizeAnswer(value) !== canonical);
    const fields = [
      [t('Tvoja odpoveď', 'Your answer'), response.answer || t('Bez odpovede', 'No answer')],
      [t('Správna odpoveď', 'Correct answer'), response.label]
    ];
    if (aliases.length) fields.push([t('Uznávané varianty', 'Also accepted'), aliases.join(' · ')]);
    for (const [name, value] of fields) {
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = name;
      definition.textContent = value;
      details.append(term, definition);
    }
    item.append(status, details);
    const pin = pins.get(response.id);
    if (pin.area || $('dynamic-labels').checked) {
      firstReview ??= pin;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.reviewId = pin.id;
      button.textContent = pin.area ? t('Ukázať oblasť na modeli', 'Show area on model') :
        t('Ukázať pin na modeli', 'Show pin on model');
      button.setAttribute('aria-label', button.textContent + ' · ' + pin.label);
      button.onclick = () => {
        reviewPin(pin);
        if (compactLayout.matches) $('viewport').scrollIntoView({ block: 'start' });
      };
      item.append(button);
    }
    return item;
  }));
  const review = pins.get(reviewedPinId) ?? firstReview;
  if (review) reviewPin(review);
  else { markers.clear(); callouts.set([]); }
}

function drawExam() {
  if ($('answer-form').hidden) return;
  const question = exam.current();
  if (!question) {
    $('exam-view-note').hidden = true;
    renderExamFeedback();
    const result = exam.results();
    const elapsed = Math.round(performance.now() - attemptInfo.startTick);
    const budget = project.exam.count * project.exam.secondsPerPin * 1000;
    practice.save(result, {...attemptInfo, completedAt: attemptInfo.startedAt + Math.min(elapsed, budget)});
    $('exam-results').append(practicePanel);
    renderExamResults(result);
    $('score').focus({ preventScroll: true });
    return;
  }
  if (question.id !== activeQuestion?.id) {
    activeQuestion = question;
    renderExamFeedback();
    const { isolated, overlay } = focusExamAnchor(question.anchor);
    const pin = project.pins.find(item => item.id === question.id);
    areaOverlay.sync(surface, pin?.area ? [pin] : [], question.id, $('area-glow').checked, overlay);
    markers.clear();
    addMarker(question.anchor, overlay ? overlayHead : selectedMaterial, overlay ? overlayShaft : steel);
    callouts.set($('dynamic-labels').checked ? [{ anchor: question.anchor,
      number: question.number, label: '?', active: true }] : []);
    $('exam-view-note').hidden = !isolated && !overlay;
    $('question-number').textContent = `Pin ${question.number} / ${question.total}`;
    $('answer').value = '';
    $('answer').focus({ preventScroll: true });
  }
  const remaining = `${Math.ceil(question.remainingMs / 1000)} s`;
  if ($('timer').textContent !== remaining) $('timer').textContent = remaining;
}

$('exam-settings').onsubmit = event => {
  event.preventDefault();
  if (busy || !project) return;
  try {
    saveSettings();
    const available = project.pins.filter(pin => pin.inExam).length;
    if (available < project.exam.count) {
      const count = project.exam.count;
      status(`Do testu treba zaradiť aspoň ${count} pinov. Teraz ich je ${available}.`,
        `Enable at least ${count} pins for the test. Currently enabled: ${available}.`, true);
      return;
    }
    exam = createExam(project);
    attemptInfo = {id: Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join(''),
      startedAt: Date.now(), startTick: performance.now(), modelId: project.modelId, modelName: $('model-name').textContent};
    reviewedPinId = null;
    $('responses').replaceChildren();
    selectPart(null);
    closeForm();
    editorView = { camera: camera.position.clone(), target: controls.target.clone() };
    surface.setPartExplosion(0);
    $('separation-tools').hidden = true;
    $('detected-parts-panel').hidden = true;
    $('structure-panel').hidden = true;
    $('editing').hidden = true;
    $('files').hidden = true;
    $('workflow').hidden = true;
    document.body.classList.add('exam-mode');
    $('exam-panel').hidden = false;
    $('answer-form').hidden = false;
    $('exam-results').hidden = true;
    if (compactLayout.matches) window.scrollTo(0, 0);
    resize();
    status();
    drawExam();
  } catch (error) {
    status(error.message, error.message, true);
  }
};
$('answer-form').onsubmit = event => {
  event.preventDefault();
  if (activeQuestion) exam.submit(activeQuestion.id, $('answer').value);
  drawExam();
};
$('exit-exam').onclick = () => {
  $('practice-home').append(practicePanel);
  exam = null;
  reviewedPinId = null;
  areaOverlay.clear();
  activeQuestion = null;
  $('exam-panel').hidden = true;
  $('structure-panel').hidden = false;
  $('detected-parts-panel').hidden = false;
  $('separation-tools').hidden = detectedParts.length < 2;
  $('editing').hidden = false;
  $('files').hidden = false;
  $('workflow').hidden = false;
  document.body.classList.remove('exam-mode');
  resize();
  camera.position.copy(editorView.camera);
  controls.target.copy(editorView.target);
  editorView = null;
  updateVisibility();
  applySeparation();
};

async function withLoading(action, onError, loadingModel = false) {
  if (busy) return;
  busy = true;
  if (loadingModel) {
    $('viewport').setAttribute('aria-busy', 'true');
    document.querySelector('.load-skeleton').hidden = false;
  }
  $('marker-file').disabled = $('reset-marker').disabled = true;
  for (const element of $('files').querySelectorAll('input, select, button')) element.disabled = true;
  $('pin-file').disabled = true;
  $('export').disabled = true;
  try {
    await action();
  } catch (error) {
    onError(error);
  } finally {
    busy = false;
    $('viewport').removeAttribute('aria-busy');
    document.querySelector('.load-skeleton').hidden = true;
    $('marker-file').disabled = !project;
    $('reset-marker').disabled = !customMarker;
    for (const element of $('files').querySelectorAll('input, select, button')) element.disabled = false;
    $('pin-file').disabled = !project;
    $('export').disabled = !project;
    $('editing').hidden = !project;
    $('structure-panel').hidden = !project;
    $('detected-parts-panel').hidden = !project;
  }
}

async function openFile(input, action) {
  const file = input.files[0];
  input.value = '';
  if (file) {
    const model = input.id === 'model-file';
    if (model) status('Načítavam model…', 'Loading model…');
    await withLoading(() => action(file), error => {
      if (model) status('Model sa nepodarilo otvoriť. Vyber platný samostatný súbor GLB.', 'Could not open this model. Choose a valid, self-contained GLB file.', true);
      else status(error.message, error.message, true);
    }, model);
  }
}

$('go-parts').onclick = () => showWorkflowStep('parts-step');
$('go-pins').onclick = () => showWorkflowStep('pins-step');
$('reset-view').onclick = () => {
  if (!project || exam) return;
  controls.target.copy(separationCenter);
  camera.position.copy(homeDirection).setLength(4 * separationScale / Math.min(1, camera.aspect)).add(controls.target);
  controls.update();
};
const fullscreen = $('fullscreen');
const pane = document.documentElement;
fullscreen.hidden = !document.fullscreenEnabled || !pane.requestFullscreen;
function fullscreenLabel() {
  const active = document.fullscreenElement === pane;
  fullscreen.ariaLabel = active ? t('Zavrieť celú obrazovku', 'Exit full screen') : t('Celá obrazovka', 'Full screen');
  fullscreen.title = fullscreen.ariaLabel;
  fullscreen.setAttribute('aria-pressed', String(active));
}
document.addEventListener('fullscreenchange', fullscreenLabel);
$('language').addEventListener('change', () => queueMicrotask(fullscreenLabel));
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement === pane) await document.exitFullscreen();
    else await pane.requestFullscreen();
  } catch { status('Celá obrazovka nie je v tomto prehliadači dostupná.', 'Full screen is unavailable in this browser.', true); }
};
function showSample(which) {
  return withLoading(async () => {
    status('Načítavam model…', 'Loading model…');
    await openSample(which);
    status();
  }, error => {
    $('model-choice').value = activeModelChoice ?? which;
    status(`Ukážkový model sa nepodarilo načítať. ${error.message}`, `Could not load the sample model. ${error.message}`, true);
  }, true);
}

$('model-choice').onchange = event => showSample(event.target.value);
function replaceMarker(next) {
  const previous = customMarker;
  customMarker = next;
  renderEditorMarkers();
  previous?.template.dispose();
  if (previous) disposeModel(previous.model);
  $('marker-name').textContent = next?.name ?? '';
  $('reset-marker').disabled = !next;
}
$('reset-marker').onclick = () => { replaceMarker(null); status(); };
$('marker-file').onchange = event => openFile(event.target, async file => {
  const bytes = await file.arrayBuffer();
  if (bytes.byteLength < 20 || new DataView(bytes).getUint32(0, true) !== 0x46546c67) {
    throw new Error(t('Vyber súbor GLB.', 'Choose a GLB file.'));
  }
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (/^(blob|data):/i.test(url)) return url;
    throw new Error(t('Vlož všetky zdroje do súboru GLB.', 'Embed all resources in the GLB.'));
  });
  const { scene: model } = await new GLTFLoader(manager).parseAsync(bytes, '');
  let template;
  try {
    template = createMarkerTemplate(model, shaftLength + displayExtent * .011);
  } catch (error) {
    disposeModel(model);
    throw error;
  }
  replaceMarker({ model, template, name: file.name });
  status();
});
$('model-file').onchange = event => openFile(event.target, async file => {
  const bytes = await file.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const modelId = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, '0')).join('');
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => /^(blob|data):/i.test(url) ? url : 'data:application/octet-stream,');
  const { scene: model } = await new GLTFLoader(manager).parseAsync(bytes, '');
  try {
    setModel(model, modelId, file.name);
  } catch (error) {
    disposeModel(model);
    throw error;
  }
  activeModelChoice = 'custom';
  $('model-choice').value = 'custom';
  renderDetectedParts();
  status('Model načítaný. Pridaj pin alebo načítaj uložené polohy.', 'Model loaded. Add a pin or import saved positions.');
});
$('pin-file').onchange = event => openFile(event.target, async file => {
  const imported = parseProject(await file.text());
  if (imported.modelId !== project?.modelId) {
    status('Polohy patria k inému modelu. Najprv otvor príslušný model.',
      'These pins belong to a different model. Open that model first.', true);
    return;
  }
  for (const pin of imported.pins) {
    surface.resolve(pin.anchor);
    if (pin.area) surface.areaTools(pin.anchor.mesh).patches(pin.area.triangleRanges);
  }
  for (const pin of project.pins) savedAreaHistory.delete(historyKey(pin.id));
  project = imported;
  selectedPartAnchor = null;
  closeForm();
  renderSettings();
  status(`Načítané piny: ${project.pins.length}.`, `Pins imported: ${project.pins.length}.`);
});
$('export').onclick = () => {
  if (busy || !project) return;
  try {
    saveSettings();
    const url = URL.createObjectURL(new Blob([serializeProject(project)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'atlas-pins.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status('Polohy a pravidlá testu sú stiahnuté ako JSON.', 'Pin positions and test settings downloaded as JSON.');
  } catch (error) {
    status(error.message, error.message, true);
  }
};

$('editing').hidden = true;
$('structure-panel').hidden = true;
await showSample($('model-choice').value);
