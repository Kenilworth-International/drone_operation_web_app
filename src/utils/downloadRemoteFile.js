/**
 * Download a remote image/file in the browser.
 * On localhost, Node upload URLs are rewritten to same-origin paths so CRA's
 * /uploads proxy can serve them without a cross-origin fetch.
 */

export function filenameFromUrl(url, fallback = 'download') {
  try {
    const path = String(url || '').split('?')[0];
    const name = path.split('/').filter(Boolean).pop();
    if (name && /\.[a-z0-9]{2,5}$/i.test(name)) return decodeURIComponent(name);
  } catch (_) {
    /* ignore */
  }
  return fallback;
}

export function resolveMediaFetchUrl(url) {
  if (!url) return url;
  const value = String(url);
  if (value.startsWith('data:') || value.startsWith('blob:')) return value;
  if (typeof window === 'undefined') return value;
  try {
    const parsed = new URL(value, window.location.origin);
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    if (
      isLocal &&
      (parsed.pathname.startsWith('/uploads/') || parsed.pathname.startsWith('/documents/'))
    ) {
      return `${parsed.pathname}${parsed.search}`;
    }
  } catch (_) {
    /* ignore */
  }
  return value;
}

function isFileBlob(blob, contentType) {
  const type = String(blob?.type || contentType || '').toLowerCase();
  if (!type) return blob && blob.size > 0;
  return !type.includes('application/json') && !type.includes('text/html');
}

async function fetchFileBlob(url, credentials) {
  const res = await fetch(url, { credentials });
  if (!res.ok) throw new Error(`download failed: ${res.status}`);
  const blob = await res.blob();
  if (!isFileBlob(blob, res.headers.get('content-type'))) {
    throw new Error('download returned non-file content');
  }
  return blob;
}

function triggerBlobDownload(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

function triggerAnchorFallback(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export async function downloadRemoteFile(url, filename) {
  if (!url) return;
  const name = filename || filenameFromUrl(url, 'download');
  const fetchUrl = resolveMediaFetchUrl(url);
  const candidates = fetchUrl === url ? [url] : [fetchUrl, url];

  for (const candidate of candidates) {
    for (const credentials of ['include', 'omit']) {
      try {
        const blob = await fetchFileBlob(candidate, credentials);
        triggerBlobDownload(blob, name);
        return;
      } catch (_) {
        /* try next candidate / credentials */
      }
    }
  }

  triggerAnchorFallback(url, name);
}
