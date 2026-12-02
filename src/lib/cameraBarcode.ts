import { BitArray, ChecksumException, Code128Reader, FormatException, NotFoundException } from '@zxing/library';

type PreviewBounds = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;

/** Project the visible guide into the centered, object-fit: cover video. */
export function cameraGuideCrop(videoWidth: number, videoHeight: number, preview: PreviewBounds, guide: PreviewBounds) {
  const scale = Math.max(preview.width / videoWidth, preview.height / videoHeight);
  const videoLeft = preview.left + (preview.width - videoWidth * scale) / 2;
  const videoTop = preview.top + (preview.height - videoHeight * scale) / 2;
  const x = Math.max(0, Math.ceil((guide.left - videoLeft) / scale));
  const y = Math.max(0, Math.ceil((guide.top - videoTop) / scale));
  const right = Math.min(videoWidth, Math.floor((guide.left + guide.width - videoLeft) / scale));
  const bottom = Math.min(videoHeight, Math.floor((guide.top + guide.height - videoTop) / scale));
  return { x, y, width: right - x, height: bottom - y };
}

const scanLines = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.25, 0.75, 0.18, 0.82, 0.1, 0.9];
const contrastLevels = [1, 0.86, 0.72, 1.13];
const windowInsets = [0.16, 0.1, 0.04, 0];

function decodeCenteredRow(reader: Code128Reader, y: number, luminance: Uint8ClampedArray, row: BitArray, inset: number) {
  const width = luminance.length;
  const center = width / 2;
  const rowWidth = row.getSize();
  let total = 0;
  for (let x = inset; x < width - inset; x++) total += luminance[x]!;

  for (const contrast of contrastLevels) {
    const threshold = total / rowWidth * contrast;
    row.clear();
    for (let x = 0; x < rowWidth; x++) {
      if (luminance[x + inset]! < threshold) row.set(x);
    }
    for (const reversed of [false, true]) {
      if (reversed) row.reverse();
      try {
        const result = reader.decodeRow(y, row, undefined);
        const [start, stop] = result.getResultPoints();
        if (!start || !stop) continue;
        const left = start.getX() + inset;
        const right = stop.getX() + inset;
        // Start and stop pattern centers must bracket the aim point. This also rules
        // out two different side-by-side labels being eligible on the same scan line.
        if (left < center && right > center && right - left >= width * 0.55
          && Math.abs((left + right) / 2 - center) <= width * 0.15) return result.getText();
      } catch (error) {
        if (!(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException)) throw error;
      }
    }
  }
  return null;
}

/** A code, null for no candidate, or undefined for an uncertain frame. */
export function createCameraGuideDecoder() {
  const reader = new Code128Reader();

  return ({ width, height, data }: Pick<ImageData, 'data' | 'width' | 'height'>): string | null | undefined => {
    if (width < 2 || height < 2) return null;
    const luminance = new Uint8ClampedArray(width);
    // A partial neighbor at the edge can yield a false start pattern. Try centered
    // windows first, then expand to the full guide for wider labels.
    const windows = [...new Set(windowInsets.map((fraction) => Math.floor(width * fraction)))].map((inset) => ({
      inset, row: new BitArray(width - 2 * inset),
    }));
    const rows = new Set(scanLines.map((fraction) => Math.floor(height * fraction)));
    let code: string | null = null;
    let matchingRows = 0;

    for (const y of rows) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        luminance[x] = (data[index]! * 299 + data[index + 1]! * 587 + data[index + 2]! * 114) / 1000;
      }
      for (const { inset, row } of windows) {
        const text = decodeCenteredRow(reader, y, luminance, row, inset);
        if (!text) continue;
        if (code !== null && code !== text) return undefined;
        code = text;
        matchingRows++;
        break;
      }
    }
    return code === null || matchingRows >= 2 ? code : undefined;
  };
}

export function createCameraScanConfirmation() {
  let previous: string | null | undefined;
  let accepted: string | null = null;
  let emptyFrames = 0;

  return (code: string | null | undefined): string | null => {
    emptyFrames = code === null ? emptyFrames + 1 : 0;
    if (emptyFrames >= 4) accepted = null;
    const confirmed = Boolean(code && code === previous && code !== accepted);
    previous = code;
    if (!confirmed || !code) return null;
    accepted = code;
    return code;
  };
}
