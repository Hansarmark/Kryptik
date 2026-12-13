/* Kryptik — © 2026 Hansarmark — Apache-2.0 */

const OPAQUE_MIN = 250;
const HEAD = 9;
const MAGIC = [0x4B, 0x52, 0x59, 0x31];
const enc = new TextEncoder();

const concat = (arr) => { const o = new Uint8Array(arr.reduce((n, a) => n + a.length, 0)); let p = 0; arr.forEach((a) => { o.set(a, p); p += a.length; }); return o; };
const opaqueOf = (px) => { let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] >= OPAQUE_MIN) n++; return n; };
const carriers = (px) => { const idx = []; for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= OPAQUE_MIN) idx.push(i); return idx; };
const bitPos = (bit, idx) => idx[bit / 3 | 0] + bit % 3;

function writeBits(px, bytes, posOf) {
  for (let i = 0; i < bytes.length; i++) for (let k = 0; k < 8; k++) {
    const p = posOf(i * 8 + k); px[p] = (px[p] & 0xFE) | ((bytes[i] >> (7 - k)) & 1);
  }
}
function readBits(px, n, posOf) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 8; k++) v = (v << 1) | (px[posOf(i * 8 + k)] & 1); out[i] = v; }
  return out;
}

async function orderStream(rk) {
  const hk = await crypto.subtle.importKey("raw", enc.encode(rk), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  let counter = 0, buf = new Uint8Array(0), pos = 0;
  return async function next32() {
    if (buf.length - pos < 4) {
      const c = new Uint8Array(4); new DataView(c.buffer).setUint32(0, counter++);
      buf = new Uint8Array(await crypto.subtle.sign("HMAC", hk, concat([enc.encode("kryptik-lsb-order"), c]))); pos = 0;
    }
    const v = new DataView(buf.buffer, buf.byteOffset + pos, 4).getUint32(0); pos += 4; return v;
  };
}
async function randomOrder(rk, n, k) {
  const next = await orderStream(rk), map = new Map(), at = (i) => map.has(i) ? map.get(i) : i;
  const order = new Array(k);
  for (let i = 0; i < k; i++) {
    const range = n - i, lim = Math.floor(0x100000000 / range) * range;
    let r; do { r = await next(); } while (r >= lim);
    const j = i + (r % range);
    order[i] = at(j);
    if (j !== i) map.set(j, at(i));
  }
  return order;
}

// Opérations exposées au thread principal

function doOpaque({ buffer }) {
  const px = new Uint8ClampedArray(buffer);
  return { result: opaqueOf(px) };
}

async function doEmbed({ buffer, all, scatterKey }) {
  const px = new Uint8ClampedArray(buffer);
  const idx = carriers(px);
  if (all.length * 8 > idx.length * 3) throw "TOO_LONG";
  writeBits(px, all.slice(0, HEAD), (b) => bitPos(b, idx));
  const data = all.slice(HEAD);
  if (scatterKey) {
    const remaining = idx.length * 3 - HEAD * 8;
    const order = await randomOrder(scatterKey, remaining, data.length * 8);
    writeBits(px, data, (b) => bitPos(HEAD * 8 + order[b], idx));
  } else {
    writeBits(px, data, (b) => bitPos(HEAD * 8 + b, idx));
  }
  return { result: px.buffer, transfer: [px.buffer] };
}

async function doExtract({ buffer, rk }) {
  const px = new Uint8ClampedArray(buffer);
  const idx = carriers(px);
  const totalBits = idx.length * 3, total = Math.floor(totalBits / 8);
  if (total < HEAD) throw "NO_MESSAGE";
  const h = readBits(px, HEAD, (b) => bitPos(b, idx));
  if (MAGIC.some((v, i) => h[i] !== v)) throw "NO_MESSAGE";
  const n = ((h[5] << 24) | (h[6] << 16) | (h[7] << 8) | h[8]) >>> 0;
  if (n > total - HEAD) throw "CORRUPT";
  let data;
  if (h[4] & 8) {
    if (!rk) throw "NEED_KEY";
    const remaining = totalBits - HEAD * 8, k = n * 8;
    if (k > remaining) throw "CORRUPT";
    const order = await randomOrder(rk, remaining, k);
    data = readBits(px, n, (b) => bitPos(HEAD * 8 + order[b], idx));
  } else {
    data = readBits(px, n, (b) => bitPos(HEAD * 8 + b, idx));
  }
  return { result: { header: h, data }, transfer: [data.buffer] };
}

// dérivation de clé (mot de passe) et chiffrement AES-256-GCM
async function deriveKey(pw, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function headerAad(flags, n) {
  return new Uint8Array([...MAGIC, flags & ~8, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}
async function doPwEncrypt({ pw, flags, data }) {
  const bytes = new Uint8Array(data);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = headerAad(flags, bytes.length + 44);
  const k = await deriveKey(pw, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, k, bytes));
  const out = concat([salt, iv, ct]);
  return { result: out.buffer, transfer: [out.buffer] };
}
async function doPwDecrypt({ pw, flags, n, p }) {
  const pbytes = new Uint8Array(p);
  const aad = headerAad(flags, n);
  const k = await deriveKey(pw, pbytes.slice(0, 16));
  let raw;
  try {
    raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: pbytes.slice(16, 28), additionalData: aad }, k, pbytes.slice(28)));
  } catch (e) { throw "BAD_PASSWORD"; }
  return { result: raw.buffer, transfer: [raw.buffer] };
}

function doVerifyIntact({ buffer, all }) {
  try {
    const px = new Uint8ClampedArray(buffer);
    const idx = carriers(px);
    const out = readBits(px, all.length, (b) => bitPos(b, idx));
    return { result: out.every((v, i) => v === all[i]) };
  } catch (e) {
    return { result: false };
  }
}

function doDiff({ a, b, w, h }) {
  const av = new Uint8ClampedArray(a), bv = new Uint8ClampedArray(b);
  const d = new Uint8ClampedArray(av.length);
  let n = 0;
  for (let i = 0; i < av.length; i += 4) {
    const ch = av[i] !== bv[i] || av[i + 1] !== bv[i + 1] || av[i + 2] !== bv[i + 2];
    if (ch) { n++; d[i] = 255; d[i + 1] = 70; d[i + 2] = 70; d[i + 3] = 255; }
    else { d[i] = av[i]; d[i + 1] = av[i + 1]; d[i + 2] = av[i + 2]; d[i + 3] = 60; }
  }
  return { result: { diffBuffer: d.buffer, n }, transfer: [d.buffer] };
}

const OPS = { opaque: doOpaque, embed: doEmbed, extract: doExtract, diff: doDiff, pwEncrypt: doPwEncrypt, pwDecrypt: doPwDecrypt, verifyIntact: doVerifyIntact };

self.onmessage = async (e) => {
  const { id, type, payload } = e.data;
  try {
    const op = OPS[type];
    if (!op) throw "UNKNOWN_OP";
    const { result, transfer } = await op(payload);
    self.postMessage({ id, ok: true, result }, transfer || []);
  } catch (error) {
    self.postMessage({ id, ok: false, error: typeof error === "string" ? error : String(error && error.message || error) });
  }
};