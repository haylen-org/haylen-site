import { unpack } from './archive.mjs';
import { limits } from './project.mjs';

const runnerLink = 'haylen-runner://open/url/';

export function projectZipUrl(text) {
  const trimmed = text.trim();
  let url;
  try {
    if (trimmed.toLowerCase().startsWith(runnerLink)) {
      url = new URL(decodeURIComponent(trimmed.slice(runnerLink.length)));
    } else {
      url = new URL(trimmed);
    }
  } catch {
    throw new Error('Enter the full URL of a project ZIP, starting with https:// or http://.');
  }

  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Use an HTTP or HTTPS project ZIP URL without a username or password.');

  url.hash = '';
  return url.href;
}

export async function downloadProject(url, signal, onProgress) {
  let response;
  try {
    response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error(
      'Could not reach the ZIP. Check the address and whether the server allows this site to download it.',
    );
  }

  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Could not download the ZIP (HTTP ${response.status}).`);
  }

  const length = Number(response.headers.get('Content-Length'));
  const total =
    Number.isSafeInteger(length) && length > 0 && !response.headers.has('Content-Encoding') ? length : null;
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    if (total > limits.bytes) throw new Error('This ZIP is too large. Choose one smaller than 64 MB.');
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limits.bytes) throw new Error('This ZIP is too large. Choose one smaller than 64 MB.');
      chunks.push(value);
      onProgress(size, total);
    }
  } catch (error) {
    if (!signal.aborted) await reader.cancel();
    throw error;
  } finally {
    reader.releaseLock();
  }

  signal.throwIfAborted();
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return unpack(bytes);
}
