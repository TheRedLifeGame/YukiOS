export function getWindowScale() {
  const transform = getComputedStyle(document.documentElement).transform;
  const scale = transform === "none" ? 1 : new DOMMatrixReadOnly(transform).a;
  return scale > 0 ? scale : 1;
}

export function getWindowGeometrySpace(win, rect = win.getBoundingClientRect()) {
  const style = getComputedStyle(win);
  const scale = getWindowScale();
  const left = Number.parseFloat(style.left);
  const top = Number.parseFloat(style.top);
  const originX =
    rect.left - (Number.isFinite(left) ? left : win.offsetLeft) * scale;
  const originY =
    rect.top - (Number.isFinite(top) ? top : win.offsetTop) * scale;
  return { scale, originX, originY };
}
