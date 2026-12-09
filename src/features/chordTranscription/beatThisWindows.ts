// The browser ONNX export takes exactly 30 seconds at 50 feature frames per second.
export const BEAT_THIS_WINDOW_FRAMES = 1500;
const BORDER_FRAMES = 6;

// Follow the reference split_piece and keep_first: github.com/CPJKU/beat_this/blob/main/beat_this/inference.py#L93
export function* beatThisWindows(frames: number) {
  // Discard six predictions at each edge, so consecutive inputs share 12 frames.
  const stride = BEAT_THIS_WINDOW_FRAMES - 2 * BORDER_FRAMES;
  const lastStart = Math.max(-BORDER_FRAMES, frames + BORDER_FRAMES - BEAT_THIS_WINDOW_FRAMES);
  for (let outputStart = 0; outputStart < frames; outputStart += stride) {
    // Shift the final input back to reach the song end, but write only frames not yet covered.
    const inputStart = Math.min(outputStart - BORDER_FRAMES, lastStart);
    const outputEnd = Math.min(outputStart + stride, frames);
    yield { inputStart, outputStart, outputEnd };
  }
}
