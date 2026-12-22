export function copyCanvasBitmap(source, target) {
  if (!source.width || !source.height) return;
  target.getContext?.("2d")?.drawImage(source, 0, 0);
}

// Native DOM cloning copies canvas attributes but leaves the bitmap empty.
export function cloneAuthoredContent(source) {
  const clone = source.cloneNode(true);
  if (source.matches?.("canvas")) copyCanvasBitmap(source, clone);
  const canvases = clone.querySelectorAll?.("canvas");
  if (canvases?.length) {
    const originals = source.querySelectorAll("canvas");
    canvases.forEach((canvas, index) => copyCanvasBitmap(originals[index], canvas));
  }
  return clone;
}
