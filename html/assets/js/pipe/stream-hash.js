// hash-wasm 4.12.0, MIT. Only load the local SHA-256 build for large transfers.
export async function createStreamHash() {
  const { createSHA256 } = await import('../../vendor/hash-wasm/sha256.js');
  return createSHA256();
}

// RTC message callbacks cannot await module loading. Keep the startup queue
// bounded and fail closed if the hasher cannot keep up or cannot be loaded.
export function receiveStreamHash(create = createStreamHash) {
  let hash, failed = false, queued = [], bytes = 0;
  const ready = create().then(h => {
    if (failed) return;
    for (const chunk of queued) h.update(chunk);
    hash = h;
  }).catch(() => { failed = true; }).finally(() => { queued = []; });

  return {
    update(buffer) {
      if (failed) return;
      const chunk = new Uint8Array(buffer);
      if (hash) {
        try { hash.update(chunk); } catch { failed = true; }
      } else if ((bytes += chunk.byteLength) <= 16 * 1024 * 1024) {
        queued.push(chunk);
      } else {
        failed = true;
        queued = [];
      }
    },
    async matches(expected) {
      await ready;
      if (failed || !hash || typeof expected !== 'string') return false;
      try { return hash.digest('hex') === expected; } catch { return false; }
    },
  };
}

export async function hashPrefix(hash, file, offset) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > file.size) {
    throw new RangeError('Invalid resume offset');
  }
  const step = 1024 * 1024;
  for (let start = 0; start < offset; start += step) {
    const part = file.slice(start, Math.min(start + step, offset));
    hash.update(new Uint8Array(await part.arrayBuffer()));
  }
}
