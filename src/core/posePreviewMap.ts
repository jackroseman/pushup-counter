/**
 * Map a Vision point from the upright portrait camera buffer onto the preview card.
 * Vision origin is bottom-left. The preview uses resizeAspectFill, so the buffer is
 * scaled to cover the card and the overflow is cropped equally on both sides.
 *
 * Output and preview are both portrait-rotated and mirrored, so Vision x already
 * matches the selfie preview. Only y is flipped into UIKit's top-left origin.
 */
export function previewPointFromVision(
  x: number,
  y: number,
  buffer: { width: number; height: number },
  bounds: { width: number; height: number },
): { x: number; y: number } | null {
  if (!(buffer.width > 1 && buffer.height > 1 && bounds.width > 1 && bounds.height > 1)) return null;
  if (![x, y].every(Number.isFinite)) return null;
  const scale = Math.max(bounds.width / buffer.width, bounds.height / buffer.height);
  const drawnW = buffer.width * scale;
  const drawnH = buffer.height * scale;
  const offsetX = (bounds.width - drawnW) / 2;
  const offsetY = (bounds.height - drawnH) / 2;
  return {
    x: offsetX + x * drawnW,
    y: offsetY + (1 - y) * drawnH,
  };
}
