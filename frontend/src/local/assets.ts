/**
 * Download of the model files into the browser cache. A file is fetched once and read from the cache
 * afterwards, so the board works without a network connection after the first load.
 */

export const CACHE = "goyai-model-v1";

export type Progress = { loaded: number; total: number };

/**
 * The bytes of a file, from the cache when it is there and from the network otherwise.
 * @param onProgress Called with the bytes received so far while the file downloads.
 */
export async function fetchCached(url: string, onProgress?: (received: number) => void): Promise<Uint8Array> {
  const cache = typeof caches === "undefined" ? null : await caches.open(CACHE).catch(() => null);
  const hit = cache ? await cache.match(url) : undefined;
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    onProgress?.(bytes.length);

    return bytes;
  }

  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not download ${url} (status ${response.status}).`);
  const reader = response.clone().body!.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress?.(received);
  }
  await cache?.put(url, response).catch(() => undefined);

  const bytes = new Uint8Array(received);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }

  return bytes;
}
