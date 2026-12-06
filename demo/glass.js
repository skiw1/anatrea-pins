const byId = id => document.getElementById(id);
const compact = matchMedia('(max-width: 760px)');

const sheet = byId('sheet-content');
const grabber = byId('grabber');
const nav = byId('workflow');
const steps = [...nav.querySelectorAll('[data-step]')];
const choice = byId('model-choice');
let expanded = false;

function currentStep() {
  return steps.find(button => button.hasAttribute('aria-current')) ?? steps[0];
}
function syncSheet() {
  document.body.classList.toggle('sheet-expanded', compact.matches && expanded);
  sheet.inert = compact.matches && !expanded;
  const sk = document.documentElement.lang === 'sk';
  grabber.setAttribute('aria-expanded', String(expanded));
  grabber.ariaLabel = expanded ? (sk ? 'Zbaliť panel' : 'Collapse inspector') : (sk ? 'Rozbaliť panel' : 'Expand inspector');
  const step = currentStep();
  nav.style.setProperty('--step-index', steps.indexOf(step));
  const exam = document.body.classList.contains('exam-mode');
  byId('sheet-title').textContent = exam ? (sk ? 'Praktický test' : 'Practical test') : step.textContent.trim();
  const action = byId('peek-action');
  const labels = [['Otvoriť GLB','Open GLB'],['Upraviť','Adjust'],['Pridať pin','Add pin'],['Nastaviť','Set up'],['Stiahnuť','Download']];
  action.textContent = exam ? (sk ? 'Odpoveď' : 'Answer') : labels[steps.indexOf(step)][sk ? 0 : 1];
  if(step.dataset.step==='pins-step' && !byId('pin-form').hidden) action.textContent=sk?'Upraviť':'Edit';
  byId('reset-view').title = byId('reset-view').ariaLabel;
}
function setExpanded(value) {
  expanded = value;
  syncSheet();
}
grabber.addEventListener('click', () => setExpanded(!expanded));
let startY;
let suppressClick = false;
grabber.addEventListener('pointerdown', event => {startY=event.clientY;suppressClick=false;grabber.setPointerCapture(event.pointerId);});
grabber.addEventListener('pointerup', event => {
  const delta = event.clientY-startY;
  if (Math.abs(delta)>20) {suppressClick=true;setExpanded(delta<0);}
});
grabber.addEventListener('click', event => {
  if(suppressClick){suppressClick=false;event.stopImmediatePropagation();}
},true);
byId('peek-action').addEventListener('click', () => {
  const step = currentStep().dataset.step;
  if (!document.body.classList.contains('exam-mode')) {
    if(step==='model-step'){byId('model-file').click();return;}
    if(step==='export-step'){byId('export').click();return;}
  }
  setExpanded(true);
  if(step==='pins-step' && byId('pin-form').hidden) byId('new-pin').click();
});
nav.addEventListener('click', event => {
  if(!event.target.closest('[data-step]')) return;
  document.body.classList.remove('inspector-closed');
  byId('toggle-inspector').setAttribute('aria-expanded','true');
  setExpanded(true);sheet.scrollTop=0;
});
for (const id of ['go-parts','go-pins','add-part-pin','edit-area']) byId(id).addEventListener('click',()=>{
  document.body.classList.remove('inspector-closed');
  byId('toggle-inspector').setAttribute('aria-expanded','true');
  setExpanded(true);
});
for (const id of ['new-area','place-pin']) byId(id).addEventListener('click',()=>{if(compact.matches)setExpanded(false);});
byId('scene').addEventListener('pointerup',()=>{
  if(compact.matches && !byId('pin-form').hidden && byId('area-tools').hidden && !byId('save-pin').disabled) setExpanded(true);
});
new MutationObserver(syncSheet).observe(nav,{attributes:true,subtree:true,attributeFilter:['aria-current']});
new MutationObserver(syncSheet).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
new MutationObserver(records=>{
  if(records.some(r=>r.attributeName==='hidden')) setExpanded(true);
}).observe(byId('exam-panel'),{attributes:true,attributeFilter:['hidden']});
compact.addEventListener('change',syncSheet);
syncSheet();

const samples = [...document.querySelectorAll('[data-sample]')];
function syncSamples(){
  for(const row of samples) {
    row.disabled=choice.disabled;
    row.setAttribute('aria-pressed',String(row.dataset.sample===choice.value));
  }
}
for(const row of samples) row.addEventListener('click',async()=>{
  if(choice.disabled || !choice.onchange || choice.value===row.dataset.sample) return;
  choice.value=row.dataset.sample;
  await choice.onchange({target:choice});syncSamples();
});
new MutationObserver(syncSamples).observe(choice,{attributes:true,attributeFilter:['disabled']});
syncSamples();

new MutationObserver(syncSheet).observe(byId('pin-form'),{attributes:true,attributeFilter:['hidden']});
function updateScrollEdges() {
  sheet.classList.toggle('more-above', sheet.scrollTop > 2);
  sheet.classList.toggle('more-below', sheet.scrollTop + sheet.clientHeight < sheet.scrollHeight - 2);
}
sheet.addEventListener('scroll', updateScrollEdges, {passive: true});
const sheetSize = new ResizeObserver(updateScrollEdges);
sheetSize.observe(sheet);
for (const child of sheet.children) sheetSize.observe(child);

const statusMessage = byId('status');
new MutationObserver(() => {
  if (statusMessage.dataset.error === 'true' && statusMessage.textContent) {
    document.body.classList.remove('inspector-closed');
    byId('toggle-inspector').setAttribute('aria-expanded', 'true');
    setExpanded(true);
  }
}).observe(statusMessage, {attributes: true, attributeFilter: ['data-error'], childList: true, subtree: true});

byId('toggle-inspector').onclick = () => {
  const closed = document.body.classList.toggle('inspector-closed');
  byId('toggle-inspector').setAttribute('aria-expanded',String(!closed));
};
compact.addEventListener('change',()=>{
  document.body.classList.remove('inspector-closed');
  byId('toggle-inspector').setAttribute('aria-expanded','true');
});
