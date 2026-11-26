import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase/config';
import { EiSeedDefaults, FB_PHOTO_SCHEME } from '../models/eiModels';

const MAX_PHOTO_DIMENSION_PX = 960;
const MAX_BASE64_CHARS = 700_000;

const photoDataUrlCache = new Map<string, string>();

function generatePhotoId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `photo_${hex}`;
}

export function extractPhotoId(uri: string): string | null {
  if (!uri || !uri.startsWith(FB_PHOTO_SCHEME)) return null;
  const id = uri.slice(FB_PHOTO_SCHEME.length).trim();
  return id || null;
}

export async function compressImageFileToBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  const bitmapOrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gagal membaca berkas foto.'));
    };
    img.src = objectUrl;
  });

  const srcWidth = bitmapOrImg.naturalWidth || bitmapOrImg.width;
  const srcHeight = bitmapOrImg.naturalHeight || bitmapOrImg.height;
  const maxSide = Math.max(srcWidth, srcHeight);
  const scale = maxSide > MAX_PHOTO_DIMENSION_PX ? MAX_PHOTO_DIMENSION_PX / maxSide : 1;
  const targetW = Math.max(1, Math.round(srcWidth * scale));
  const targetH = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia untuk kompresi foto.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(bitmapOrImg, 0, 0, targetW, targetH);

  const qualities = [0.78, 0.68, 0.56, 0.45, 0.35];
  for (const quality of qualities) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    if (base64.length >= 8 && base64.length <= MAX_BASE64_CHARS) {
      return { base64, dataUrl };
    }
  }

  // Fallback shrink to 640px if still large
  const fallbackScale = maxSide > 640 ? 640 / maxSide : 0.7;
  canvas.width = Math.max(1, Math.round(srcWidth * fallbackScale));
  canvas.height = Math.max(1, Math.round(srcHeight * fallbackScale));
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmapOrImg, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.45);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  if (base64.length < 8 || base64.length > MAX_BASE64_CHARS) {
    throw new Error('Ukuran foto terlalu besar setelah kompresi.');
  }
  return { base64, dataUrl };
}

export async function uploadPhotoToFirestore(file: File): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Silakan masuk dengan Google terlebih dahulu untuk mengunggah foto.');
  }

  const { base64, dataUrl } = await compressImageFileToBase64(file);
  const photoId = generatePhotoId();
  const docPath = `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/photos/${photoId}`;

  try {
    await setDoc(doc(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'photos', photoId), {
      workspaceId: EiSeedDefaults.SHARED_WORKSPACE_ID,
      userId: uid,
      contentBase64: base64,
      mimeType: 'image/jpeg',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    photoDataUrlCache.set(photoId, dataUrl);
    return `${FB_PHOTO_SCHEME}${photoId}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function resolvePhotoUrl(uri: string): Promise<string | null> {
  const trimmed = (uri || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }

  const photoId = extractPhotoId(trimmed);
  if (!photoId) return null;

  const cached = photoDataUrlCache.get(photoId);
  if (cached) return cached;

  const docPath = `workspaces/${EiSeedDefaults.SHARED_WORKSPACE_ID}/photos/${photoId}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', EiSeedDefaults.SHARED_WORKSPACE_ID, 'photos', photoId));
    if (!snap.exists()) return null;
    const data = snap.data();
    const contentBase64 = typeof data.contentBase64 === 'string' ? data.contentBase64 : '';
    const mimeType = typeof data.mimeType === 'string' && data.mimeType ? data.mimeType : 'image/jpeg';
    if (!contentBase64) return null;
    const dataUrl = `data:${mimeType};base64,${contentBase64}`;
    photoDataUrlCache.set(photoId, dataUrl);
    return dataUrl;
  } catch (error) {
    console.warn(`Gagal memuat foto ${docPath}:`, error);
    return null;
  }
}
