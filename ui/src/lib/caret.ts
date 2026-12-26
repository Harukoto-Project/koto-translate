export function characterAt(
  backdrop: HTMLElement,
  caret: number,
  x: number,
  y: number,
) {
  const range = document.createRange();
  if (!range.getClientRects) return caret;
  const walker = document.createTreeWalker(backdrop, NodeFilter.SHOW_TEXT);
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent!.length;
    for (const index of [caret - 1, caret]) {
      if (index < offset || index >= offset + length) continue;
      range.setStart(node, index - offset);
      range.setEnd(node, index - offset + 1);
      const inside = [...range.getClientRects()].some(
        (rect) =>
          x >= rect.left &&
          x <= rect.right &&
          y >= rect.top &&
          y <= rect.bottom,
      );
      if (inside) return index;
    }
    offset += length;
  }
  return caret;
}
