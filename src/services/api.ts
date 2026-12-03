import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import { getLanguageMeta } from '../i18n/languages.ts';

const API_BASE_URL = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function isStaticHostWithoutBackend(): boolean {
  if (API_BASE_URL) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io');
}

async function getIdToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');
  return user.getIdToken();
}

export interface UploadResult {
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
}

async function compressImageIfNeeded(file: File | Blob, fileName: string): Promise<{ blob: Blob; mimeType: string; name: string }> {
  const mime = file.type || 'application/octet-stream';
  if (!mime.startsWith('image/') || mime === 'image/gif' || file.size <= 350 * 1024) {
    return { blob: file, mimeType: mime, name: fileName };
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const maxDim = 1440;
      let width = img.naturalWidth || 1080;
      let height = img.naturalHeight || 1080;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob: file, mimeType: mime, name: fileName });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (compressed) => {
          if (compressed && compressed.size < file.size) {
            const nextName = fileName.replace(/\.[^.]+$/, '') + '.jpg';
            resolve({ blob: compressed, mimeType: 'image/jpeg', name: nextName });
          } else {
            resolve({ blob: file, mimeType: mime, name: fileName });
          }
        },
        'image/jpeg',
        0.84
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve({ blob: file, mimeType: mime, name: fileName });
    };
    img.src = objUrl;
  });
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function uploadMediaToFirestore(
  blob: Blob,
  fileName: string,
  mimeType: string,
  onProgress?: (percent: number) => void
): Promise<UploadResult> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required');

  const maxFirestoreBytes = 7_500_000; // ~10MB base64 across 20 chunks max
  if (blob.size > maxFirestoreBytes) {
    throw new Error('File is too large for browser upload (max ~7 MB). Please use a smaller photo or shorter video.');
  }

  onProgress?.(5);
  const buffer = await blob.arrayBuffer();
  const base64 = arrayBufferToBase64(buffer);
  const CHUNK_LEN = 500_000;
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += CHUNK_LEN) {
    chunks.push(base64.slice(i, i + CHUNK_LEN));
  }
  if (chunks.length === 0 || chunks.length > 20) {
    throw new Error('Media exceeds maximum supported chunk count (20).');
  }

  const rand = new Uint8Array(8);
  crypto.getRandomValues(rand);
  const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
  const mediaId = `med_${Date.now().toString(36)}_${hex}`;

  await setDoc(doc(db, 'media', mediaId), {
    id: mediaId,
    ownerId: user.uid,
    mimeType: (mimeType || 'application/octet-stream').slice(0, 100),
    fileName: fileName.slice(0, 255) || 'media',
    chunkCount: chunks.length,
    totalBytes: blob.size,
    createdAt: serverTimestamp(),
  });

  onProgress?.(20);
  for (let i = 0; i < chunks.length; i++) {
    await setDoc(doc(db, 'media', mediaId, 'chunks', `c_${i}`), {
      mediaId,
      index: i,
      data: chunks[i],
    });
    const pct = 20 + Math.round(((i + 1) / chunks.length) * 80);
    onProgress?.(pct);
  }

  return {
    url: `firestore://media/${mediaId}`,
    fileName,
    mimeType,
    size: blob.size,
  };
}

export async function uploadMedia(
  file: File | Blob,
  fileName?: string,
  onProgress?: (percent: number) => void
): Promise<UploadResult> {
  const initialName = fileName || (file instanceof File ? file.name : 'recording.webm');
  const prepared = await compressImageIfNeeded(file, initialName);

  // On static GitHub Pages without a custom backend, store directly in Firestore /media
  if (isStaticHostWithoutBackend()) {
    return uploadMediaToFirestore(prepared.blob, prepared.name, prepared.mimeType, onProgress);
  }

  try {
    const token = await getIdToken();
    const formData = new FormData();
    formData.append('file', prepared.blob, prepared.name);

    return await new Promise<UploadResult>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl('/api/upload'));
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText) as UploadResult & { error?: string };
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve({
              ...data,
              url: data.url.startsWith('/') && API_BASE_URL ? `${API_BASE_URL}${data.url}` : data.url,
            });
          } else {
            reject(new Error(data.error || 'Upload failed'));
          }
        } catch {
          reject(new Error('BACKEND_UNAVAILABLE'));
        }
      };

      xhr.onerror = () => reject(new Error('BACKEND_UNAVAILABLE'));
      xhr.send(formData);
    });
  } catch (err) {
    // Fallback cleanly to Firestore storage if Express upload route is unreachable
    if (err instanceof Error && err.message === 'BACKEND_UNAVAILABLE') {
      return uploadMediaToFirestore(prepared.blob, prepared.name, prepared.mimeType, onProgress);
    }
    throw err;
  }
}

const mediaUrlCache = new Map<string, string>();
const mediaInFlight = new Map<string, Promise<string>>();

export async function resolveMediaUrl(url?: string): Promise<string> {
  if (!url) return '';
  if (!url.startsWith('firestore://media/')) return url;

  const cached = mediaUrlCache.get(url);
  if (cached) return cached;

  const pending = mediaInFlight.get(url);
  if (pending) return pending;

  const mediaId = url.slice('firestore://media/'.length).trim();
  if (!mediaId) return '';

  const loader = (async () => {
    try {
      const [metaSnap, chunksSnap] = await Promise.all([
        getDoc(doc(db, 'media', mediaId)),
        getDocs(query(collection(db, 'media', mediaId, 'chunks'), where('mediaId', '==', mediaId))),
      ]);
      if (!metaSnap.exists() || chunksSnap.empty) return '';
      const meta = metaSnap.data() as { mimeType?: string };
      const sorted = chunksSnap.docs
        .map((d) => d.data() as { index: number; data: string })
        .sort((a, b) => a.index - b.index);
      const joinedBase64 = sorted.map((c) => c.data).join('');
      const bytes = base64ToUint8Array(joinedBase64);
      const bufferCopy = new Uint8Array(bytes.byteLength);
      bufferCopy.set(bytes);
      const blob = new Blob([bufferCopy.buffer], { type: meta.mimeType || 'application/octet-stream' });
      const blobUrl = URL.createObjectURL(blob);
      mediaUrlCache.set(url, blobUrl);
      return blobUrl;
    } catch {
      return '';
    } finally {
      mediaInFlight.delete(url);
    }
  })();

  mediaInFlight.set(url, loader);
  return loader;
}

export function useMediaSrc(url?: string): string {
  const [resolved, setResolved] = useState<string>(() => {
    if (!url) return '';
    if (!url.startsWith('firestore://media/')) return url;
    return mediaUrlCache.get(url) || '';
  });

  useEffect(() => {
    if (!url) {
      setResolved('');
      return;
    }
    if (!url.startsWith('firestore://media/')) {
      setResolved(url);
      return;
    }
    const cached = mediaUrlCache.get(url);
    if (cached) {
      setResolved(cached);
      return;
    }
    let active = true;
    void resolveMediaUrl(url).then((res) => {
      if (active) setResolved(res);
    });
    return () => {
      active = false;
    };
  }, [url]);

  return resolved;
}

export async function translateContent(
  text: string,
  targetLanguageCode: string
): Promise<{ translatedText: string; targetLanguage: string }> {
  if (isStaticHostWithoutBackend()) {
    throw new Error('On-demand AI translation requires configuring VITE_API_BASE_URL in repository variables.');
  }
  const token = await getIdToken();
  const meta = getLanguageMeta(targetLanguageCode);
  const res = await fetch(apiUrl('/api/translate'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      text,
      targetLanguageCode: meta.code,
      targetLanguageName: meta.englishName,
    }),
  });

  const data = (await res.json()) as { translatedText?: string; targetLanguage?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Translation unavailable');
  }
  return {
    translatedText: data.translatedText || '',
    targetLanguage: data.targetLanguage || meta.code,
  };
}

export async function fetchRtcConfig(): Promise<{
  iceServers: RTCIceServer[];
  turnConfigured: boolean;
}> {
  if (isStaticHostWithoutBackend()) {
    return {
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
      turnConfigured: false,
    };
  }
  const token = await getIdToken();
  const res = await fetch(apiUrl('/api/rtc/config'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load WebRTC configuration');
  return data;
}

export async function fetchServerHealth(): Promise<{
  status: string;
  firebaseProjectId: string;
  translationConfigured: boolean;
  turnConfigured: boolean;
}> {
  if (isStaticHostWithoutBackend()) {
    return {
      status: 'static-pages',
      firebaseProjectId: '',
      translationConfigured: false,
      turnConfigured: false,
    };
  }
  const res = await fetch(apiUrl('/api/health'));
  return res.json();
}
