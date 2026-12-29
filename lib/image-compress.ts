'use client';

export interface CompressedImageResult {
  file: File;
  originalSize: number;
  compressedSize: number;
}

const DEFAULT_MAX_DIMENSION = 1920;
const DEFAULT_QUALITY = 0.82;
const DEFAULT_MIN_BYTES = 300 * 1024; // 300 KB

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * Compresses large raster images client-side using HTML5 Canvas + WebP
 * while skipping small files (< 300 KB), GIFs, and SVGs.
 */
export async function compressImageFile(
  file: File,
  options?: {
    maxDimension?: number;
    quality?: number;
    minBytesToCompress?: number;
  }
): Promise<CompressedImageResult> {
  const originalSize = file.size;
  const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const quality = options?.quality ?? DEFAULT_QUALITY;
  const minBytesToCompress = options?.minBytesToCompress ?? DEFAULT_MIN_BYTES;

  if (
    originalSize <= minBytesToCompress ||
    !file.type.startsWith('image/') ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml'
  ) {
    return { file, originalSize, compressedSize: originalSize };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    URL.revokeObjectURL(objectUrl);

    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      const scale = maxDimension / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, originalSize, compressedSize: originalSize };
    }

    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, 'image/webp', quality)
    );

    if (!blob || blob.size >= originalSize) {
      return { file, originalSize, compressedSize: originalSize };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'asset';
    const compressedFile = new File([blob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: file.lastModified,
    });

    return {
      file: compressedFile,
      originalSize,
      compressedSize: compressedFile.size,
    };
  } catch {
    return { file, originalSize, compressedSize: originalSize };
  }
}
