// 浏览器端图片处理模块：
// 1. 轻量解析 JPEG EXIF DateTimeOriginal（用于友好提示“使用照片拍摄时间”）
// 2. 通过 createImageBitmap(..., { imageOrientation: 'from-image' }) + Canvas 重绘：
//    自动方向校正、彻底剥离全部 EXIF / GPS 隐私、生成 WebP 大图（<=1920px）和缩略图（<=640px）

const FULL_MAX_SIDE = 1920;
const FULL_QUALITY = 0.82;
const THUMB_MAX_SIDE = 640;
const THUMB_QUALITY = 0.78;

export function calcScaledSize(width, height, maxSide) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= maxSide) {
    return { width: w, height: h };
  }
  const ratio = maxSide / longest;
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio))
  };
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function readAscii(view, offset, length) {
  let out = '';
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i++) {
    const ch = view.getUint8(i);
    if (ch === 0) break;
    out += String.fromCharCode(ch);
  }
  return out;
}

/**
 * 从 JPEG 文件的 APP1 Exif 段中提取 DateTimeOriginal (0x9003)，返回 'YYYY-MM-DD HH:mm' 或 null。
 * 零外部依赖，任何解析失败安全返回 null。
 */
export function parseJpegExifDate(arrayBuffer) {
  try {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return null;
    }

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffda || marker === 0xffd9) break; // SOS / EOI
      const segLen = view.getUint16(offset, false);
      if (segLen < 2 || offset + segLen > view.byteLength) break;

      if (marker === 0xffe1 && segLen >= 16) {
        const exifSig = readAscii(view, offset + 2, 4);
        if (exifSig === 'Exif') {
          const tiffStart = offset + 8;
          const endianTag = view.getUint16(tiffStart, false);
          const little = endianTag === 0x4949;
          if (!little && endianTag !== 0x4d4d) return null;
          if (view.getUint16(tiffStart + 2, little) !== 42) return null;

          const ifd0Offset = view.getUint32(tiffStart + 4, little);
          const ifd0Pos = tiffStart + ifd0Offset;
          if (ifd0Pos + 2 > view.byteLength) return null;

          const ifd0Count = view.getUint16(ifd0Pos, little);
          let exifIfdOffset = 0;
          let fallbackDateOffset = 0;

          for (let i = 0; i < ifd0Count; i++) {
            const entry = ifd0Pos + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = view.getUint16(entry, little);
            if (tag === 0x8769) {
              exifIfdOffset = view.getUint32(entry + 8, little);
            } else if (tag === 0x0132) {
              fallbackDateOffset = view.getUint32(entry + 8, little);
            }
          }

          let rawDate = '';
          if (exifIfdOffset > 0) {
            const exifPos = tiffStart + exifIfdOffset;
            if (exifPos + 2 <= view.byteLength) {
              const exifCount = view.getUint16(exifPos, little);
              for (let i = 0; i < exifCount; i++) {
                const entry = exifPos + 2 + i * 12;
                if (entry + 12 > view.byteLength) break;
                const tag = view.getUint16(entry, little);
                if (tag === 0x9003 || tag === 0x9004) {
                  const valOffset = view.getUint32(entry + 8, little);
                  const count = view.getUint32(entry + 4, little);
                  rawDate = readAscii(view, tiffStart + valOffset, Math.min(count, 24));
                  if (tag === 0x9003) break;
                }
              }
            }
          }
          if (!rawDate && fallbackDateOffset > 0) {
            rawDate = readAscii(view, tiffStart + fallbackDateOffset, 24);
          }

          const m = rawDate.match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2})/);
          if (m) {
            return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`;
          }
          return null;
        }
      }
      offset += segLen;
    }
  } catch (_) {
    return null;
  }
  return null;
}

let cachedWebpSupport = null;

async function detectWebpEncodeSupport() {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/webp', 0.8));
    cachedWebpSupport = Boolean(blob && blob.type === 'image/webp');
  } catch (_) {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => { if (typeof bitmap.close === 'function') bitmap.close(); }
      };
    } catch (_) {
      // 某些格式或浏览器不支持 options 时降级到 HTMLImageElement
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`无法解码图片：${file.name}`));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(url)
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function renderToBlob(source, width, height, mime, quality) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('浏览器无法创建 Canvas 2D 上下文'));
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // 若降级为 JPEG，白底填充避免 PNG 透明区域变黑
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(source, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('图片编码失败'));
        else resolve(blob);
      },
      mime,
      quality
    );
  });
}

/**
 * 压缩用户选择的图片文件并彻底清除 EXIF/GPS 隐私。
 */
export async function processImageFile(file) {
  let exifDate = null;
  try {
    const headSlice = await file.slice(0, 131072).arrayBuffer();
    exifDate = parseJpegExifDate(headSlice);
  } catch (_) {
    exifDate = null;
  }

  const useWebp = await detectWebpEncodeSupport();
  const mime = useWebp ? 'image/webp' : 'image/jpeg';
  const ext = useWebp ? 'webp' : 'jpg';

  const decoded = await decodeImageSource(file);
  try {
    const fullSize = calcScaledSize(decoded.width, decoded.height, FULL_MAX_SIDE);
    const thumbSize = calcScaledSize(decoded.width, decoded.height, THUMB_MAX_SIDE);

    const [fullBlob, thumbBlob] = await Promise.all([
      renderToBlob(decoded.source, fullSize.width, fullSize.height, mime, FULL_QUALITY),
      renderToBlob(decoded.source, thumbSize.width, thumbSize.height, mime, THUMB_QUALITY)
    ]);

    return {
      fullBlob,
      thumbBlob,
      mime,
      ext,
      w: fullSize.width,
      h: fullSize.height,
      originalSize: file.size,
      compressedSize: fullBlob.size + thumbBlob.size,
      exifDate
    };
  } finally {
    decoded.cleanup();
  }
}
