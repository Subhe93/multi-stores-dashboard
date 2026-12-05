// jsdom globals for the rich text editor tests. Import this FIRST: the
// ProseMirror view reads `document` / `navigator` when it is loaded.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
const { window } = dom;

const define = (name, value) => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};

define('window', window);
define('document', window.document);
define('navigator', window.navigator);
for (const name of [
  'Node', 'Element', 'HTMLElement', 'Text', 'Document', 'DocumentFragment', 'DOMParser', 'MutationObserver',
  'Range', 'Selection', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle',
  'requestAnimationFrame', 'cancelAnimationFrame', 'InputEvent', 'ClipboardEvent', 'DragEvent',
]) {
  if (window[name] !== undefined) define(name, typeof window[name] === 'function' && !/^[A-Z]/.test(name) ? window[name].bind(window) : window[name]);
}
// Layout APIs jsdom lacks; the view only needs them not to throw.
const rect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} });
window.Range.prototype.getClientRects = () => [];
window.Range.prototype.getBoundingClientRect = rect;
window.Element.prototype.getClientRects = () => [];
window.Element.prototype.scrollIntoView = () => {};
window.document.elementFromPoint = () => null;

export { window };
