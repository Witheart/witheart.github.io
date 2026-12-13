import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcScaledSize,
  formatBytes,
  parseJpegExifDate
} from '../../assets/js/moments-studio/image-processor.js';

test('calcScaledSize scales down proportionally without enlarging small images', () => {
  assert.deepEqual(calcScaledSize(4000, 3000, 1920), { width: 1920, height: 1440 });
  assert.deepEqual(calcScaledSize(3000, 4000, 1920), { width: 1440, height: 1920 });
  assert.deepEqual(calcScaledSize(800, 600, 1920), { width: 800, height: 600 });
  assert.deepEqual(calcScaledSize(1280, 640, 640), { width: 640, height: 320 });
});

test('formatBytes formats bytes cleanly', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(204800), '200 KB');
  assert.equal(formatBytes(3.5 * 1024 * 1024), '3.50 MB');
});

test('parseJpegExifDate extracts DateTimeOriginal from a minimal JPEG APP1 Exif header', () => {
  // 构造带 Exif DateTimeOriginal = "2026:12:12 17:42:05\0" 的最小合法 JPEG APP1 段（Little Endian "II"）
  const dateBytes = Array.from('2026:12:12 17:42:05\0', (c) => c.charCodeAt(0));
  const tiff = [];
  const pushU16 = (v) => tiff.push(v & 0xff, (v >> 8) & 0xff);
  const pushU32 = (v) => tiff.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff);

  // TIFF header (8 bytes): "II", 42, IFD0 offset = 8
  tiff.push(0x49, 0x49);
  pushU16(42);
  pushU32(8);

  // IFD0 at offset 8: 1 entry (ExifIFDPointer tag 0x8769) -> points to offset 26
  pushU16(1);
  pushU16(0x8769); // tag
  pushU16(4);      // LONG
  pushU32(1);      // count
  pushU32(26);     // ExifIFD offset
  pushU32(0);      // next IFD = 0

  // ExifIFD at offset 26: 1 entry (DateTimeOriginal tag 0x9003) -> points to offset 44
  pushU16(1);
  pushU16(0x9003); // tag DateTimeOriginal
  pushU16(2);      // ASCII
  pushU32(20);     // count
  pushU32(44);     // value offset
  pushU32(0);      // next IFD

  // ASCII date string at offset 44
  tiff.push(...dateBytes);

  const exifHeader = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
  const app1Len = 2 + exifHeader.length + tiff.length;
  const jpeg = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe1, // APP1
    (app1Len >> 8) & 0xff, app1Len & 0xff,
    ...exifHeader,
    ...tiff,
    0xff, 0xd9  // EOI
  ]);

  assert.equal(parseJpegExifDate(jpeg.buffer), '2026-12-12 17:42');
  assert.equal(parseJpegExifDate(new Uint8Array([1, 2, 3, 4]).buffer), null);
});
