import { auth } from '../lib/firebase.ts';
import { getLanguageMeta } from '../i18n/languages.ts';

const API_BASE_URL = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

function isStaticGitHubPagesWithoutBackend(): boolean {
  return (
    !API_BASE_URL &&
    typeof window !== 'undefined' &&
    window.location.hostname.toLowerCase().endsWith('.github.io')
  );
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

export async function uploadMedia(
  file: File | Blob,
  fileName?: string,
  onProgress?: (percent: number) => void
): Promise<UploadResult> {
  if (isStaticGitHubPagesWithoutBackend()) {
    throw new Error('Media upload requires setting VITE_API_BASE_URL to your live VYNEX backend server URL.');
  }

  const token = await getIdToken();
  const formData = new FormData();
  const finalName = fileName || (file instanceof File ? file.name : 'recording.webm');
  formData.append('file', file, finalName);

  return new Promise((resolve, reject) => {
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
        reject(new Error('Invalid upload server response'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during file upload'));
    xhr.send(formData);
  });
}

export async function translateContent(
  text: string,
  targetLanguageCode: string
): Promise<{ translatedText: string; targetLanguage: string }> {
  if (isStaticGitHubPagesWithoutBackend()) {
    throw new Error('On-demand translation requires setting VITE_API_BASE_URL in GitHub Pages repository variables.');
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
  if (isStaticGitHubPagesWithoutBackend()) {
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
  if (isStaticGitHubPagesWithoutBackend()) {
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
