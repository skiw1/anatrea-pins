export function connectWorkflow(buttons, findPanel) {
  const steps = Array.from(buttons, button => ({ button, panel: findPanel(button.dataset.step) }));
  function sync() {
    for (const { button, panel } of steps) {
      if (panel.open) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
  }
  function showStep(id, scroll = false) {
    const panel = findPanel(id);
    panel.open = true;
    sync();
    if (scroll) panel.scrollIntoView({ block: 'nearest' });
  }
  for (const { button, panel } of steps) {
    button.onclick = () => {
      showStep(button.dataset.step);
      const sheet = panel.closest('#sheet-content');
      if (sheet) sheet.scrollTop = 0;
    };
    panel.addEventListener('toggle', sync);
  }
  return showStep;
}
