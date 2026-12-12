export function trackWindowPointer(target, downEvent, { move, end }) {
  const { pointerId } = downEvent;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let frame = null;
  let pending = null;

  const flush = () => {
    frame = null;
    if (!pending) return;
    const event = pending;
    pending = null;
    move(event);
  };
  const finish = (canceled) => {
    if (listeners.signal.aborted) return;
    listeners.abort();
    if (target.hasPointerCapture(pointerId))
      target.releasePointerCapture(pointerId);
    if (frame !== null) cancelAnimationFrame(frame);
    if (!canceled) flush();
    end(canceled);
  };

  target.setPointerCapture(pointerId);
  target.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointerId) return;
    pending = event;
    if (frame === null) frame = requestAnimationFrame(flush);
  }, options);
  target.addEventListener("pointerup", (event) => {
    if (event.pointerId === pointerId) finish(false);
  }, options);
  const cancel = (event) => {
    if (event.pointerId === pointerId) finish(true);
  };
  target.addEventListener("pointercancel", cancel, options);
  document.addEventListener("lostpointercapture", cancel, options);
  window.addEventListener("blur", () => finish(true), options);
  return () => finish(true);
}
