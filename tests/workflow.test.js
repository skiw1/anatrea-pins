import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectWorkflow } from '../demo/workflow.js';

test('navigation and manual disclosure changes keep the current workflow step in sync', () => {
  const opened = new Map(), scrolled = [];
  const sheet = { scrollTop: 40 };
  const buttons = ['model', 'parts', 'pins', 'test', 'export'].map(id => {
    const panel = new EventTarget();
    panel.closest = selector => selector === '#sheet-content' ? sheet : null;
    panel.scrollIntoView = options => scrolled.push([id, options.block]);
    Object.defineProperty(panel, 'open', {
      get: () => panel.isOpen,
      set(value) {
        if (value) for (const other of opened.values()) other.isOpen = false;
        panel.isOpen = value;
      }
    });
    opened.set(id, panel);
    const attributes = new Map();
    return {
      dataset: { step: id }, attributes,
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name)
    };
  });
  const selected = () => buttons.filter(button => button.attributes.get('aria-current') === 'step')
    .map(button => button.dataset.step);
  const activate = connectWorkflow(buttons, id => opened.get(id));
  buttons[1].onclick();
  assert.deepEqual(selected(), ['parts']);
  assert.equal(sheet.scrollTop, 0);
  assert.deepEqual(scrolled, []);
  activate('pins');
  assert.deepEqual(selected(), ['pins']);
  assert.equal(scrolled.length, 0);
  opened.get('test').open = true;
  opened.get('test').dispatchEvent(new Event('toggle'));
  assert.deepEqual(selected(), ['test']);
  opened.get('test').open = false;
  opened.get('test').dispatchEvent(new Event('toggle'));
  assert.deepEqual(selected(), []);
});
