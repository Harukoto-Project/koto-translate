import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

export const media = { wide: true };

window.matchMedia = (query: string) =>
  ({
    matches: query.includes('min-width') ? media.wide : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList;

window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

afterEach(() => {
  cleanup();
  localStorage.clear();
  media.wide = true;
});
