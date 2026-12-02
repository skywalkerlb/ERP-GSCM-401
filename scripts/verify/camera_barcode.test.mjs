import assert from 'node:assert/strict';
import test from 'node:test';
import JsBarcode from 'jsbarcode';
import { cameraGuideCrop, createCameraGuideDecoder, createCameraScanConfirmation } from '../../src/lib/cameraBarcode.ts';

function makeGuide(labels) {
  const width = 720;
  const height = 96;
  const shade = new Uint8Array(width * height).fill(235);
  for (const { code, center = width / 2, top = 0, bottom = height, module = 3, reverse = false } of labels) {
    const output = {};
    JsBarcode(output, code, { format: 'CODE128' });
    const bars = [...output.encodings[0].data];
    if (reverse) bars.reverse();
    const left = Math.round(center - bars.length * module / 2);
    for (const [i, char] of bars.entries()) {
      if (char === '0') continue;
      const start = Math.max(0, left + i * module);
      const end = Math.min(width, left + (i + 1) * module);
      if (start >= end) continue;
      for (let y = top; y < bottom; y++) shade.fill(70, y * width + start, y * width + end);
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < shade.length; i++) {
    data.set([shade[i], shade[i], shade[i], 255], i * 4);
  }
  return { data, width, height };
}

test('maps the visible guide across both horizontal and vertical video overflow', () => {
  const preview = { left: 20, top: 40, width: 400, height: 300 };
  const guide = { left: 60, top: 172, width: 320, height: 36 };
  assert.deepEqual(cameraGuideCrop(1600, 900, preview, guide), { x: 320, y: 396, width: 960, height: 108 });
  assert.deepEqual(cameraGuideCrop(900, 1600, preview, guide), { x: 90, y: 760, width: 720, height: 80 });
});

test('reads the centered label in either direction and accepts saved item and receipt codes', () => {
  const decode = createCameraGuideDecoder();
  for (const [code, module] of [['T8-B-PLAIN', 4], ['T8-B-STRAW', 4], ['GZ100023', 6], ['RCPT-00071', 5]]) {
    assert.equal(decode(makeGuide([{ code, module }])), code);
    assert.equal(decode(makeGuide([{ code, module, reverse: true }])), code);
  }
  assert.equal(decode(makeGuide([
    { code: 'T8-R-MILK', center: 0, module: 1 },
    { code: 'T8-B-PLAIN', module: 4 },
  ])), 'T8-B-PLAIN');
});

test('rejects off-center, distant, incomplete, and conflicting labels', () => {
  const decode = createCameraGuideDecoder();
  assert.equal(decode(makeGuide([{ code: 'T8-R-MILK', center: 135, module: 2 }])), null);
  assert.equal(decode(makeGuide([{ code: 'T8-B-PLAIN', module: 2 }])), null);
  assert.equal(decode(makeGuide([{ code: 'T8-B-PLAIN', module: 6 }])), null);
  assert.equal(decode(makeGuide([{ code: 'T8-B-PLAIN', module: 4, top: 48, bottom: 49 }])), undefined);
  assert.equal(decode(makeGuide([
    { code: 'T8-B-PLAIN', module: 4, bottom: 44 },
    { code: 'T8-B-STRAW', module: 4, top: 52 },
  ])), undefined);
});

test('requires consecutive frames and allows repeat receiving only after the label clears', () => {
  const confirm = createCameraScanConfirmation();
  const code = 'T8-B-PLAIN';
  assert.deepEqual([code, undefined, code, code, code, null, null, null, code, code].map(confirm),
    [null, null, null, code, null, null, null, null, null, null]);
  assert.deepEqual([null, null, null, null, code, code].map(confirm), [null, null, null, null, null, code]);
  assert.deepEqual([code, 'T8-B-STRAW', 'T8-B-STRAW'].map(confirm), [null, null, 'T8-B-STRAW']);
});
