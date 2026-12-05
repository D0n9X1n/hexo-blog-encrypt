'use strict';

const subtle = () => globalThis.crypto.subtle;

function hmacKey(password) {
  // Web Crypto rejects an empty key; HMAC pads both empty and 0x00 identically.
  return subtle().importKey('raw', password.length ? password : Uint8Array.of(0),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

// PBKDF2 with one iteration: each block is HMAC(salt || uint32be(counter)).
async function blocks(key, salt, len) {
  const msg = new Uint8Array(salt.length + 4);
  const view = new DataView(msg.buffer);
  const out = new Uint8Array(len);
  try {
    msg.set(salt);
    for (let i = 0; i < len; i += 32) {
      view.setUint32(salt.length, 1 + i / 32);
      const digest = new Uint8Array(await subtle().sign('HMAC', key, msg));
      try {
        out.set(digest.subarray(0, Math.min(32, len - i)), i);
      } finally {
        digest.fill(0);
      }
    }
    return out;
  } catch (error) {
    out.fill(0);
    throw error;
  } finally {
    msg.fill(0);
  }
}

const rot = (x, n) => (x << n) | (x >>> (32 - n));

function quarter(t, a, b, c, d) {
  t[b] ^= rot(t[a] + t[d], 7);
  t[c] ^= rot(t[b] + t[a], 9);
  t[d] ^= rot(t[c] + t[b], 13);
  t[a] ^= rot(t[d] + t[c], 18);
}

// RFC 7914 BlockMix: Salsa20/8 on 16-word blocks, even outputs before odd.
function mix(src, dst, x, t) {
  const r = src.length / 32;
  for (let j = 0; j < 16; j++) x[j] = src[src.length - 16 + j];
  for (let i = 0; i < 2 * r; i++) {
    for (let j = 0; j < 16; j++) x[j] ^= src[i * 16 + j];
    t.set(x);
    for (let round = 0; round < 4; round++) {
      quarter(t, 0, 4, 8, 12);
      quarter(t, 5, 9, 13, 1);
      quarter(t, 10, 14, 2, 6);
      quarter(t, 15, 3, 7, 11);
      quarter(t, 0, 1, 2, 3);
      quarter(t, 5, 6, 7, 4);
      quarter(t, 10, 11, 8, 9);
      quarter(t, 15, 12, 13, 14);
    }
    for (let j = 0; j < 16; j++) x[j] += t[j];
    dst.set(x, 16 * ((i >> 1) + (i % 2) * r));
  }
}

const pause = () => new Promise(resolve => setTimeout(resolve, 0));

// No reservation survives this checkpoint. A synchronous frame is not a task.
async function waitFrame() {
  let frame, timer, fired = false, expired = false, registered = false;
  try {
    return await new Promise(resolve => {
      frame = requestAnimationFrame(() => { fired = true; resolve(registered); });
      registered = true;
      if (!fired) timer = setTimeout(() => { expired = true; resolve(false); }, 32);
    });
  } finally {
    try { if (!fired && frame !== undefined) cancelAnimationFrame(frame); } catch { /* Already settling. */ }
    try { if (!expired && timer !== undefined) clearTimeout(timer); } catch { /* Already settling. */ }
  }
}

// Internal primitive: callers must validate wire costs before allocating.
async function scrypt(password, salt, N, r, p, len, checkpoint) {
  let deadline = 0;
  if (checkpoint === undefined) checkpoint = async () => {
    try {
      if (document.hidden) return pause();
      if (typeof globalThis.scheduler.yield === 'function' && typeof cancelAnimationFrame === 'function') {
        const now = performance.now();
        if (now >= deadline) {
          if (await waitFrame()) { deadline = performance.now() + 12; return; }
          if (document.hidden) return; // The watchdog delivered a real task; recheck next time.
        } else {
          const task = globalThis.scheduler.yield();
          if (task && typeof task.then === 'function') { await task; return; }
        }
      }
    } catch { /* Missing or failed platform API: use timers for this job. */ }
    checkpoint = pause;
    await pause();
  };
  const owned = [];
  const own = array => { owned.push(array); return array; };
  try {
    const key = await hmacKey(password);
    const B = own(await blocks(key, salt, 128 * r * p));
    const view = new DataView(B.buffer);
    const w = 32 * r;
    const V = own(new Uint32Array(N * w)); // Reused for all p lanes.
    const xy = own(new Uint32Array(2 * w));
    const x = own(new Uint32Array(16));
    const t = own(new Uint32Array(16));
    let a = xy.subarray(0, w), b = xy.subarray(w), steps = 0;

    for (let lane = 0; lane < p; lane++) {
      const off = lane * w;
      for (let j = 0; j < w; j++) a[j] = view.getUint32(4 * (off + j), true);
      for (let i = 0; i < 2 * N; i++) {
        if (i < N) {
          V.set(a, i * w);
        } else {
          // Integerify: N is a power of two, so only the low word matters.
          const k = (a[w - 16] & (N - 1)) * w;
          for (let j = 0; j < w; j++) a[j] ^= V[k + j];
        }
        mix(a, b, x, t);
        const swap = a;
        a = b;
        b = swap;
        if (++steps % 2048 === 0) await checkpoint(steps, owned);
      }
      for (let j = 0; j < w; j++) view.setUint32(4 * (off + j), a[j], true);
    }
    return await blocks(key, B, len);
  } finally {
    for (const array of owned) array.fill(0);
  }
}

module.exports = { hmacKey, blocks, mix, scrypt };
