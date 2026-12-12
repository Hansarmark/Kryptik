/* Kryptik — © 2026 Hansarmark — Apache-2.0 */
(function () {
"use strict";
const N_ = (s) => s;
const t = (s, v) => I18N.t(s, v);
const MAGIC = [0x4B, 0x52, 0x59, 0x31];
const HEAD = 9, METER = 20;
const enc = new TextEncoder(), dec = new TextDecoder();
const $ = (i) => document.getElementById(i);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

let pxWorker = null, pxReqId = 0;
const pxPending = new Map();
function getPxWorker() {
  if (!pxWorker) {
    pxWorker = new Worker("js/pixel-worker.js");
    pxWorker.onmessage = (e) => {
      const { id, ok, result, error } = e.data, p = pxPending.get(id);
      if (!p) return;
      pxPending.delete(id);
      ok ? p.resolve(result) : p.reject(error);
    };
  }
  return pxWorker;
}
function pxCall(type, payload, transfer) {
  return new Promise((resolve, reject) => {
    const id = ++pxReqId;
    pxPending.set(id, { resolve, reject });
    getPxWorker().postMessage({ id, type, payload }, transfer || []);
  });
}

let pgpLoad = null;
function ensurePgp() {
  if (window.openpgp) return Promise.resolve();
  if (!pgpLoad) {
    pgpLoad = new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = "vendor/openpgp.min.js";
      s.onload = () => resolve();
      s.onerror = () => resolve();
      document.head.appendChild(s);
    });
  }
  return pgpLoad;
}

document.querySelectorAll("details").forEach((d) => {
  if (d.querySelector('[id^="pgp-"]')) d.addEventListener("toggle", () => { if (d.open) ensurePgp(); });
});
const K_H = N_("Dépose une image ici, ou touche pour en choisir une");
const K_R = N_("Dépose l’image reçue ici, ou touche pour la choisir");
const K_FILE_MSG = N_("Importer le message depuis un fichier texte");
const K_FILE_TXT = N_("Importer le texte reçu depuis un fichier");
const K_FILE_PGP = N_("Importer une clé PGP depuis un fichier (.asc, .pgp)");
const K_FILE_TO_HIDE = N_("Dépose un fichier ici, ou touche pour en choisir un");
const TAGS = [N_("Chuchote dans les pixels."), N_("Ton secret, déguisé en photo."), N_("Rien à signaler sur cette image."),
  N_("Un message, zéro indice."), N_("Les pixels savent tenir leur langue.")];
const tagIdx = Math.floor(Math.random() * TAGS.length);
const SUP_NOTE = {
  words: N_("Une suite de mots ordinaires qui n’a aucun sens à la lecture : passe les filtres automatiques et un simple coup d’œil, pas quelqu’un qui la lit vraiment. Même un message court demande plus de 130 mots."),
  invisible: N_("Des caractères invisibles glissés dans un texte que tu écris, qui paraît inchangé. Plus faible : convient à une note ou un document, pas à un texte que quelqu’un va vérifier de près.")
};
let imgH = null, imgR = null, blobOut = null, origName = "image", origExt = "", outCanvas = null, lastAll = null, showDiff = false;
let lastKind = null, lastTextOut = "", lastRevealedText = "", shareSupported = false, msgFileLoaded = false, txtFileLoaded = false;
let pgpPrivFileLoaded = false, pgpEncPubFileLoaded = false, pgpPubFileLoaded = false, pgpDecPrivFileLoaded = false;
let hideFile = null, revealedFile = null;

// taille (Ko/Mo/Go)
function formatSize(n) {
  if (n < 1024) return t("{n} octets", { n });
  const units = ["Ko", "Mo", "Go"]; let v = n / 1024, u = 0;
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
  return (Math.round(v * 10) / 10).toLocaleString(I18N.lang()) + " " + units[u];
}

// glitch de titre
function scramble(el, text, ms) {
  if (calm) { el.textContent = text; return; }
  const chars = Array.from(text), noise = "#%&@$01<>/|+*?!", t0 = performance.now();
  (function frame(now) {
    const p = Math.min(1, (now - t0) / ms), done = p * chars.length;
    el.textContent = chars.map((c, i) => (i < done || /\s/.test(c)) ? c : noise[Math.floor(Math.random() * noise.length)]).join("");
    if (p < 1) requestAnimationFrame(frame);
  })(t0);
}
scramble($("logo-t"), "Kryptik", 900);
$("logo").onclick = () => scramble($("logo-t"), "Kryptik", 700);

// modes et mdp
function mode(hide) {
  $("p-hide").hidden = !hide; $("p-reveal").hidden = hide;
  $("t-hide").setAttribute("aria-pressed", hide); $("t-reveal").setAttribute("aria-pressed", !hide);
  document.body.dataset.mode = hide ? "hide" : "reveal";
}
$("t-hide").onclick = () => mode(true);
$("t-reveal").onclick = () => mode(false);
document.querySelectorAll(".show-pw").forEach((c) => {
  c.onchange = () => { c.dataset.target.split(/\s+/).forEach((id) => { $(id).type = c.checked ? "text" : "password"; }); };
});

// images
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = async () => {
      const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext("2d", { willReadFrequently: true });
      x.globalCompositeOperation = "copy";
      x.drawImage(im, 0, 0);
      const data = x.getImageData(0, 0, c.width, c.height).data;
      c.op = await pxCall("opaque", { buffer: data.buffer }, [data.buffer]);
      URL.revokeObjectURL(url); res(c);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      // problèmes potentiels .tiff
      tiffLoad(file).then(res, () => rej(new Error(t("Image illisible."))));
    };
    im.src = url;
  });
}

const OPAQUE_MIN = 250;
const opaqueOf = (px) => { let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] >= OPAQUE_MIN) n++; return n; };
const capacity = (op) => Math.floor(op * 3 / 8) - HEAD;

function wire(dropId, fileId, nameId, onImg) {
  const d = $(dropId), f = $(fileId);
  const take = (file) => {
    if (!file) return;
    loadImage(file).then((c) => { $(nameId).textContent = file.name + " — " + c.width + " × " + c.height + " px"; onImg(c, file.name); })
      .catch((e) => { $(nameId).textContent = e.message; onImg(null); });
  };
  f.onchange = () => take(f.files[0]);
  ["dragover", "dragenter"].forEach((ev) => d.addEventListener(ev, (e) => { e.preventDefault(); d.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => d.addEventListener(ev, () => d.classList.remove("over")));
  d.addEventListener("drop", (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); });
}
// fichier texte (support « Mots »)
function readTextFile(file) {
  return file.text ? file.text() : new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(file);
  });
}
function wireTextDrop(dropId, fileId, nameId, onText) {
  const d = $(dropId), f = $(fileId);
  const take = (file) => {
    if (!file) return;
    readTextFile(file).then((txt) => { $(nameId).textContent = file.name; onText(txt); })
      .catch((e) => { $(nameId).textContent = e.message || String(e); });
  };
  f.onchange = () => take(f.files[0]);
  ["dragover", "dragenter"].forEach((ev) => d.addEventListener(ev, (e) => { e.preventDefault(); d.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => d.addEventListener(ev, () => d.classList.remove("over")));
  d.addEventListener("drop", (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); });
}
// fichier (support « Cacher un fichier »)
function readFileBytes(file) {
  return file.arrayBuffer ? file.arrayBuffer().then((b) => new Uint8Array(b)) : new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(new Uint8Array(r.result)); r.onerror = () => rej(r.error); r.readAsArrayBuffer(file);
  });
}
function wireFileDrop(dropId, fileId, onFile) {
  const d = $(dropId), f = $(fileId);
  const take = (file) => {
    if (!file) return;
    readFileBytes(file).then((bytes) => onFile(file, bytes)).catch((e) => fail(e));
    function fail(e) { $("name-file-to-hide").textContent = e.message || String(e); }
  };
  f.onchange = () => take(f.files[0]);
  ["dragover", "dragenter"].forEach((ev) => d.addEventListener(ev, (e) => { e.preventDefault(); d.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => d.addEventListener(ev, () => d.classList.remove("over")));
  d.addEventListener("drop", (e) => { e.preventDefault(); take(e.dataTransfer.files[0]); });
}

// crypto & bits
const concat = (arr) => { const o = new Uint8Array(arr.reduce((n, a) => n + a.length, 0)); let p = 0; arr.forEach((a) => { o.set(a, p); p += a.length; }); return o; };
async function key(pw, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  // 600 000 itérations (recommandation OWASP 2023)
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
// idx : liste des positions (octets RGBA) des pixels opaques ; un bit -> canal 0..2.
const carriers = (px) => { const idx = []; for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= OPAQUE_MIN) idx.push(i); return idx; };
const bitPos = (bit, idx) => idx[bit / 3 | 0] + bit % 3;
// posOf(i) donne, pour le i-ième bit d'une suite d'octets, la position (octet RGBA) où
// l'écrire ou le lire : séquentielle par défaut, ou dérivée d'une clé de répartition
// (voir randomOrder) quand l'appelant veut éparpiller les bits dans l'image.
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
// Répartition (pseudo-)aléatoire des pixels (facultative, clé de répartition)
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

function headerAad(flags, n) {
  return new Uint8Array([...MAGIC, flags & ~8, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}
function encodeFileEnvelope(name, mime, bytes) {
  const nameBytes = enc.encode(name || "fichier").slice(0, 65535), mimeBytes = enc.encode(mime || "application/octet-stream").slice(0, 255);
  const head = new Uint8Array(2 + nameBytes.length + 1 + mimeBytes.length);
  head[0] = (nameBytes.length >>> 8) & 255; head[1] = nameBytes.length & 255;
  head.set(nameBytes, 2); head[2 + nameBytes.length] = mimeBytes.length; head.set(mimeBytes, 2 + nameBytes.length + 1);
  return concat([head, bytes]);
}
function decodeFileEnvelope(bytes) {
  if (bytes.length < 3) throw new Error(t("Fichier caché illisible : il a probablement été altéré."));
  const nameLen = (bytes[0] << 8) | bytes[1];
  if (bytes.length < 2 + nameLen + 1) throw new Error(t("Fichier caché illisible : il a probablement été altéré."));
  const name = dec.decode(bytes.slice(2, 2 + nameLen));
  const mimeLen = bytes[2 + nameLen], mimeStart = 2 + nameLen + 1;
  if (bytes.length < mimeStart + mimeLen) throw new Error(t("Fichier caché illisible : il a probablement été altéré."));
  const mime = dec.decode(bytes.slice(mimeStart, mimeStart + mimeLen));
  return { name, mime, data: bytes.slice(mimeStart + mimeLen) };
}

async function buildPayload(msg, pw, sk, passphrase, recipientPub, fileEnvelope) {
  let flags = 0, data;
  const rcpt = (recipientPub || "").trim();
  if (fileEnvelope) { data = fileEnvelope; flags |= 16; }
  else if (rcpt) {
    await ensurePgp();
    if (!window.openpgp) throw new Error(t("La bibliothèque PGP n’a pas pu se charger."));
    let encryptionKeys;
    try { encryptionKeys = await openpgp.readKey({ armoredKey: rcpt }); }
    catch (e) { throw new Error(t("Clé publique du destinataire illisible.")); }
    let signingKeys;
    if (sk) {
      try {
        let pk = await openpgp.readPrivateKey({ armoredKey: sk });
        if (!pk.isDecrypted()) pk = await openpgp.decryptKey({ privateKey: pk, passphrase });
        signingKeys = pk;
      } catch (e) { throw new Error(t("Clé PGP illisible ou phrase secrète incorrecte.")); }
    }
    let armored;
    try {
      armored = await openpgp.encrypt({ message: await openpgp.createMessage({ text: msg }), encryptionKeys, signingKeys, format: "armored" });
    } catch (e) { throw new Error(t("Échec du chiffrement PGP pour le destinataire.")); }
    data = enc.encode(armored); flags |= 4;
  } else if (sk) {
    await ensurePgp();
    if (!window.openpgp) throw new Error(t("La bibliothèque PGP n’a pas pu se charger."));
    let sig;
    try {
      let pk = await openpgp.readPrivateKey({ armoredKey: sk });
      if (!pk.isDecrypted()) pk = await openpgp.decryptKey({ privateKey: pk, passphrase });
      sig = await openpgp.sign({ message: await openpgp.createMessage({ text: msg }), signingKeys: pk, detached: true });
    } catch (e) { throw new Error(t("Clé PGP illisible ou phrase secrète incorrecte.")); }
    data = enc.encode(JSON.stringify({ m: msg, s: sig })); flags |= 2;
  } else data = enc.encode(msg);
  if (pw) {
    flags |= 1;
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const aad = headerAad(flags, data.length + 44);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, await key(pw, salt), data));
    data = concat([salt, iv, ct]);
  }
  const n = data.length;
  return concat([new Uint8Array([...MAGIC, flags, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]), data]);
}
// déchiffre un message PGP
async function pgpDecryptForRecipient(armored) {
  await ensurePgp();
  if (!window.openpgp) throw new Error(t("La bibliothèque PGP n’a pas pu se charger."));
  const skDec = $("pgp-dec-priv").value.trim();
  if (!skDec) throw new Error(t("Ce message est chiffré pour un destinataire PGP : colle ta clé privée (section « Déchiffrer avec ma clé privée PGP »)."));
  let pk;
  try {
    pk = await openpgp.readPrivateKey({ armoredKey: skDec });
    if (!pk.isDecrypted()) pk = await openpgp.decryptKey({ privateKey: pk, passphrase: $("pgp-dec-pass").value });
  } catch (e) { throw new Error(t("Clé privée PGP illisible ou phrase secrète incorrecte.")); }
  let msgObj;
  try { msgObj = await openpgp.readMessage({ armoredMessage: armored }); }
  catch (e) { throw new Error(t("Message PGP illisible : il a probablement été altéré.")); }
  const pub = $("pgp-pub").value.trim();
  let verificationKeys;
  if (pub) { try { verificationKeys = [await openpgp.readKey({ armoredKey: pub })]; } catch (e) { /* clé illisible */ } }
  let res;
  try { res = await openpgp.decrypt({ message: msgObj, decryptionKeys: pk, verificationKeys }); }
  catch (e) { throw new Error(t("Déchiffrement impossible : clé privée incorrecte, ou message corrompu.")); }
  let note = "";
  if (verificationKeys) {
    const id = res.signatures[0].keyID.toHex().toUpperCase();
    try { await res.signatures[0].verified; note = t("Signature valide (clé {id}).", { id }); }
    catch (e) { note = t("Signature invalide, ou clé qui ne correspond pas ({id}).", { id }); }
  } else if (res.signatures && res.signatures.length) {
    note = t("Message signé, mais aucune clé publique d’expéditeur fournie pour vérifier.");
  }
  return { txt: res.data, note };
}
// lit l'en-tête KRY1
async function parsePayload(buf, noMsg, corrupt) {
  if (buf.length < HEAD || MAGIC.some((v, i) => buf[i] !== v)) throw new Error(noMsg);
  const n = ((buf[5] << 24) | (buf[6] << 16) | (buf[7] << 8) | buf[8]) >>> 0;
  if (n > buf.length - HEAD) throw new Error(corrupt);
  const flags = buf[4], p = buf.slice(HEAD, HEAD + n);
  let raw;
  if (flags & 1) {
    const pw = $("pw-r").value;
    if (!pw) throw new Error(t("Ce message est chiffré : saisis le mot de passe."));
    const aad = headerAad(flags, n);
    try { raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: p.slice(16, 28), additionalData: aad }, await key(pw, p.slice(0, 16)), p.slice(28))); }
    catch (e) { throw new Error(t("Mot de passe incorrect.")); }
  } else raw = p;
  if (flags & 16) return { file: decodeFileEnvelope(raw) };
  let txt = dec.decode(raw), note = "";
  if (flags & 4) return pgpDecryptForRecipient(txt);
  if (flags & 2) { const o = JSON.parse(txt); txt = o.m; note = await verify(o.m, o.s); }
  return { txt, note };
}

// support « Mots »
// Liste de 2048 mots (public/js/wordlist.js) : 11 bits par mot
const WBITS = 11, MIN_WORDS = 140;
const wordsNeeded = (byteLen) => Math.max(MIN_WORDS, Math.ceil(byteLen * 8 / WBITS));
let WORD_INDEX = null;
function wordIndex() {
  if (!WORD_INDEX) { WORD_INDEX = new Map(); (window.KRYPTIK_WORDS || []).forEach((w, i) => WORD_INDEX.set(w, i)); }
  return WORD_INDEX;
}
function bitsToWords(bytes) {
  const words = wordsNeeded(bytes.length), totalBits = words * WBITS;
  const full = concat([bytes, crypto.getRandomValues(new Uint8Array(Math.ceil(totalBits / 8) - bytes.length))]);
  const out = [];
  for (let w = 0; w < words; w++) {
    let v = 0;
    for (let b = 0; b < WBITS; b++) {
      const bitIdx = w * WBITS + b, byteIdx = bitIdx >> 3, bitInByte = 7 - (bitIdx & 7);
      v = (v << 1) | ((full[byteIdx] >> bitInByte) & 1);
    }
    out.push(window.KRYPTIK_WORDS[v]);
  }
  return out.join(" ");
}
function wordsToBits(text) {
  const idxMap = wordIndex();
  const list = text.trim().split(/\s+/).filter(Boolean).map((w) => w.toLowerCase());
  const indices = list.map((w) => {
    const i = idxMap.get(w);
    if (i === undefined) throw new Error(t("Texte illisible : un mot ne fait pas partie de la liste."));
    return i;
  });
  const nBytes = Math.floor(indices.length * WBITS / 8), out = new Uint8Array(nBytes);
  for (let i = 0; i < nBytes; i++) {
    let v = 0;
    for (let k = 0; k < 8; k++) {
      const bitIdx = i * 8 + k, wIdx = (bitIdx / WBITS) | 0, bitInW = bitIdx % WBITS;
      v = (v << 1) | ((indices[wIdx] >> (WBITS - 1 - bitInW)) & 1);
    }
    out[i] = v;
  }
  return out;
}

// support « Caractères invisibles »
const ZW0 = "​", ZW1 = "‌";
function bytesToZW(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) for (let k = 7; k >= 0; k--) s += ((bytes[i] >> k) & 1) ? ZW1 : ZW0;
  return s;
}
function zwToBytes(s) {
  const bits = [];
  for (const ch of s) { if (ch === ZW0) bits.push(0); else if (ch === ZW1) bits.push(1); }
  const n = bits.length >> 3, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 8; k++) v = (v << 1) | bits[i * 8 + k]; out[i] = v; }
  return out;
}
function invisEncode(cover, bytes) {
  const zw = bytesToZW(bytes), chars = Array.from(cover || "");
  if (!chars.length) return zw;
  const perGap = Math.ceil(zw.length / chars.length);
  let out = "", zi = 0;
  for (let i = 0; i < chars.length; i++) {
    out += chars[i];
    if (zi < zw.length) { out += zw.slice(zi, zi + perGap); zi += perGap; }
  }
  if (zi < zw.length) out += zw.slice(zi);
  return out;
}
function invisDecode(s) { return zwToBytes(s); }

// sélection support
function supH() { return document.querySelector("input[name=sup-h]:checked").value; }
function updateSupH() {
  const s = supH();
  if (s !== "image" && hideFile) { $("file-to-hide").value = ""; setHideFile(null); }
  $("sup-h-image-box").hidden = s !== "image";
  $("sup-h-invis-box").hidden = s !== "invisible";
  $("sup-h-words-box").hidden = s !== "words";
  $("del-h").hidden = s === "image" ? !imgH : true;
  $("sup-h-note").textContent = s === "image" ? "" : t(SUP_NOTE[s]);
  $("out-h").hidden = true;
  refreshHide();
}
document.querySelectorAll("input[name=sup-h]").forEach((r) => r.onchange = updateSupH);

// cacher
for (let i = 0; i < METER; i++) $("meter").appendChild(document.createElement("i"));
function setMeter(r) {
  const n = r > 0 ? Math.min(METER, Math.ceil(r * METER)) : 0;
  Array.from($("meter").children).forEach((b, i) => b.className = i < n ? "on" : "");
  $("meter").classList.toggle("bad", r > 1);
}
function refreshHide() {
  const s = supH(), cap = $("cap"), go = $("go-h");
  const pwOn = !!$("pw-h").value;
  $("pw-h-confirm-wrap").hidden = !pwOn;
  if (!pwOn) $("pw-h-confirm").value = "";
  const pwMismatch = pwOn && $("pw-h-confirm").value !== $("pw-h").value;
  $("pw-confirm-err").hidden = !pwMismatch;
  let len, pgpOn = false, encOn = false, pgpExtra = 0;
  if (hideFile) {
    len = hideFile.envelope.length;
  } else {
    len = enc.encode($("msg").value).length;
    pgpOn = !!$("pgp-priv").value.trim(); encOn = !!$("pgp-enc-pub").value.trim();
    pgpExtra = encOn ? Math.ceil(len * 0.4) + 700 : (pgpOn ? 900 : 0);
  }
  $("pgp-clear-warn").hidden = !(pgpOn && !pwOn && !encOn);
  if (s === "image") {
    if (!imgH) { cap.textContent = t("Choisis d’abord une image."); cap.classList.remove("bad"); setMeter(0); go.disabled = true; return; }
    const max = capacity(imgH.op), need = len + (pwOn ? 44 : 0) + pgpExtra, bad = need > max;
    cap.textContent = bad ? t("Trop long : {need} octets pour {max} disponibles.", { need, max }) : t("{n} octets sur {max} disponibles.", { n: len, max });
    cap.classList.toggle("bad", bad); setMeter(need / max); go.disabled = bad || len === 0 || pwMismatch;
    return;
  }
  setMeter(0); cap.classList.remove("bad");
  if (s === "words") {
    const need = HEAD + len + (pwOn ? 44 : 0) + pgpExtra;
    cap.textContent = t("{n} mots environ.", { n: wordsNeeded(need) });
    go.disabled = len === 0 || pwMismatch;
    return;
  }
  // invisible
  if (!$("cover-h").value.trim()) { cap.textContent = t("Écris d’abord un texte porteur."); go.disabled = true; return; }
  cap.textContent = ""; go.disabled = len === 0 || pwMismatch;
}
wire("drop-h", "file-h", "name-h", (c, fn) => {
  imgH = c; origName = fn || "image";
  origExt = ((/\.([a-z0-9]+)$/i.exec(fn || "") || [])[1] || "").toLowerCase();
  $("del-h").hidden = !c; $("out-h").hidden = true; fmtUi(); refreshHide();
});
["msg", "pw-h", "pw-h-confirm", "pgp-priv", "pgp-enc-pub", "cover-h"].forEach((id) => $(id).oninput = refreshHide);
wireTextDrop("drop-msg-file", "file-msg", "name-msg-file", (txt) => { $("msg").value = txt; msgFileLoaded = true; refreshHide(); });
wireTextDrop("drop-pgp-priv", "file-pgp-priv", "name-pgp-priv", (txt) => { $("pgp-priv").value = txt.trim(); pgpPrivFileLoaded = true; refreshHide(); });
wireTextDrop("drop-pgp-enc-pub", "file-pgp-enc-pub", "name-pgp-enc-pub", (txt) => { $("pgp-enc-pub").value = txt.trim(); pgpEncPubFileLoaded = true; refreshHide(); });

// cacher un fichier quelconque
function setHideFile(file, bytes) {
  hideFile = file ? { name: file.name || "fichier", envelope: encodeFileEnvelope(file.name, file.type, bytes) } : null;
  $("file-h-clear").hidden = !hideFile;
  $("name-file-to-hide").textContent = hideFile ? (hideFile.name + " — " + formatSize(bytes.length)) : t(K_FILE_TO_HIDE);
  $("msg").closest(".field").hidden = !!hideFile;
  $("pgp-priv").closest("details").hidden = !!hideFile;
  $("pgp-enc-pub").closest("details").hidden = !!hideFile;
  refreshHide();
}
wireFileDrop("drop-file-h", "file-to-hide", (file, bytes) => setHideFile(file, bytes));
$("file-h-clear").onclick = () => { $("file-to-hide").value = ""; setHideFile(null); };

async function drawDiff(a, b, w, h) {
  const c = $("diff"); c.width = w; c.height = h;
  const x = c.getContext("2d");
  const { diffBuffer, n } = await pxCall("diff", { a: a.buffer, b: b.buffer, w, h }, [a.buffer, b.buffer]);
  x.putImageData(new ImageData(new Uint8ClampedArray(diffBuffer), w, h), 0, 0);
  const L = I18N.lang(), f = (v) => v.toLocaleString(L);
  const pct = (100 * n / (w * h)).toLocaleString(L, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  $("stats").textContent = t("{n} pixels modifiés sur {total} ({pct} %). À l’œil, impossible de les repérer.", { n: f(n), total: f(w * h), pct });
}

async function hideInImage(all, out, scatterKey) {
  const w = imgH.width, h = imgH.height;
  const id = imgH.getContext("2d").getImageData(0, 0, w, h);
  const orig = new Uint8ClampedArray(id.data);
  if (scatterKey) all[4] |= 8;
  let newBuf;
  try {
    newBuf = await pxCall("embed", { buffer: id.data.buffer, all, scatterKey }, [id.data.buffer]);
  } catch (code) {
    throw new Error(code === "TOO_LONG" ? t("Message trop long pour cette image.") : String(code));
  }
  const newPx = new Uint8ClampedArray(newBuf);
  const o = document.createElement("canvas"); o.width = w; o.height = h;
  o.getContext("2d").putImageData(new ImageData(newPx, w, h), 0, 0); outCanvas = o; lastAll = all; lastKind = "image";
  blobOut = await new Promise((r) => o.toBlob(r, "image/png"));
  const im = $("res"); if (im.src) URL.revokeObjectURL(im.src);
  im.src = URL.createObjectURL(blobOut);
  await drawDiff(orig, newPx, o.width, o.height);
  $("diff").hidden = true; im.hidden = false; showDiff = false; setTg();
  $("fmt-box").hidden = false; $("name-box").hidden = false; $("tg").hidden = false;
  $("txt-out-box").hidden = true; $("cp").hidden = true; $("dl").hidden = false; $("sh").hidden = !shareSupported;
  const ok = out.querySelector(".ok"), s = document.createElement("strong");
  s.textContent = t("Mission accomplie."); ok.textContent = "";
  ok.append(s, " " + t("L’image garde son secret. Envoie-la comme fichier ou document, pas comme photo : une messagerie la compresserait et le message serait perdu."));
  out.classList.remove("err"); out.hidden = false; out.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
}

function showTextResult(text, out, note) {
  $("res").hidden = true; $("diff").hidden = true; $("fmt-box").hidden = true; $("name-box").hidden = true; $("tg").hidden = true; $("sh").hidden = true;
  $("stats").textContent = ""; lastTextOut = text; lastKind = "text";
  $("txt-out-box").hidden = false; $("txt-out").value = text; $("cp").hidden = false; $("dl").hidden = false;
  const ok = out.querySelector(".ok"), s = document.createElement("strong");
  s.textContent = t("Mission accomplie."); ok.textContent = "";
  ok.append(s, " " + note);
  out.classList.remove("err"); out.hidden = false; out.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
}

$("go-h").onclick = async function () {
  this.disabled = true;
  const out = $("out-h"), s = supH();
  try {
    const msg = $("msg").value, pw = $("pw-h").value, sk = hideFile ? "" : $("pgp-priv").value.trim();
    const all = await buildPayload(msg, pw, sk, $("pgp-pass").value, hideFile ? "" : $("pgp-enc-pub").value, hideFile ? hideFile.envelope : null);
    if (s === "image") {
      await hideInImage(all, out, $("rk-h").value.trim());
    } else if (s === "words") {
      showTextResult(bitsToWords(all), out, t("Le message est caché dans une suite de mots ordinaires. Envoie-le tel quel, collé dans un message ou un document : il ne se distingue pas d’un texte normal au premier coup d’œil et passe la plupart des filtres automatiques."));
    } else {
      showTextResult(invisEncode($("cover-h").value, all), out, t("Le message est caché dans des caractères invisibles glissés dans ton texte porteur, qui paraît inchangé à l’écran. Il ne résiste pas à quelqu’un qui colle le texte dans un outil montrant les caractères invisibles, ou qui le retape à la main."));
    }
  } catch (e) {
    $("stats").textContent = ""; out.classList.add("err"); out.hidden = false;
    out.querySelector(".ok").textContent = e.message;
    $("res").hidden = true; $("diff").hidden = true; $("txt-out-box").hidden = true; $("cp").hidden = true;
  }
  refreshHide();
};

function setTg() { $("tg").textContent = showDiff ? t("Revoir l’image") : t("Voir les pixels modifiés"); }
$("tg").onclick = () => {
  showDiff = $("diff").hidden;
  $("diff").hidden = !showDiff; $("res").hidden = showDiff; setTg();
};

const LOSSY = ["jpg", "jpeg", "jfif", "gif", "avif"], KEEP = LOSSY.concat(["png", "bmp", "webp", "tiff", "tif"]);
const fmt = () => document.querySelector("input[name=fm]:checked").value;
function fmtUi() {
  const ok = KEEP.includes(origExt);
  $("fm-orig").disabled = !ok;
  if (!ok && fmt() === "orig") $("fm-png").checked = true;
  $("fm-orig-l").textContent = ok ? t("Extension d’origine (.{ext})", { ext: origExt }) : t("Extension d’origine (format non géré)");
  let n = "";
  if (fmt() === "orig" && ok) {
    if (LOSSY.includes(origExt)) n = t("Le .{ext} perd des pixels à chaque enregistrement et détruirait ton message. Kryptik garde donc une vraie image PNG, simplement nommée .{ext}. Elle s’ouvre normalement, mais une appli qui la recompresse efface le message.", { ext: origExt });
    else if (origExt !== "png") n = t("Le fichier sera réellement encodé en .{ext}, sans perte. Kryptik vérifie que le message survit avant d’enregistrer.", { ext: origExt });
  }
  $("fmt-note").textContent = n;
}
document.querySelectorAll("input[name=fm]").forEach((r) => r.onchange = fmtUi);

function flatten(c) {
  const f = document.createElement("canvas"); f.width = c.width; f.height = c.height;
  const x = f.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, f.width, f.height); x.drawImage(c, 0, 0);
  return f;
}
function bmpBlob(c) {
  const w = c.width, h = c.height, d = c.getContext("2d").getImageData(0, 0, w, h).data;
  const rs = (w * 3 + 3) & ~3, sz = 54 + rs * h, b = new Uint8Array(sz), v = new DataView(b.buffer);
  b[0] = 0x42; b[1] = 0x4D; v.setUint32(2, sz, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
  v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, rs * h, true);
  for (let y = 0; y < h; y++) { let o = 54 + (h - 1 - y) * rs; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; b[o++] = d[i + 2]; b[o++] = d[i + 1]; b[o++] = d[i]; } }
  return new Blob([b], { type: "image/bmp" });
}
// .tff - encodeur/décodeur maison
const TIFF_PIX = 154;
function tiffBytes(c) {
  const w = c.width, h = c.height, d = c.getContext("2d").getImageData(0, 0, w, h).data;
  const ifd = 8, bps = ifd + 2 + 11 * 12 + 4, pix = bps + 8;
  const b = new Uint8Array(pix + w * h * 4), v = new DataView(b.buffer);
  b[0] = 0x49; b[1] = 0x49; v.setUint16(2, 42, true); v.setUint32(4, ifd, true);
  v.setUint16(ifd, 11, true);
  const E = (o, tag, type, cnt, val) => { v.setUint16(o, tag, true); v.setUint16(o + 2, type, true); v.setUint32(o + 4, cnt, true); v.setUint32(o + 8, val, true); };
  E(ifd + 2, 256, 4, 1, w); E(ifd + 14, 257, 4, 1, h); E(ifd + 26, 258, 3, 4, bps);
  b[bps] = 8; b[bps + 2] = 8; b[bps + 4] = 8; b[bps + 6] = 8;
  E(ifd + 38, 259, 3, 1, 1); E(ifd + 50, 262, 3, 1, 2); E(ifd + 62, 273, 4, 1, pix);
  E(ifd + 74, 277, 3, 1, 4); E(ifd + 86, 278, 4, 1, h); E(ifd + 98, 279, 4, 1, w * h * 4);
  E(ifd + 110, 284, 3, 1, 1); E(ifd + 122, 338, 3, 1, 2); v.setUint32(ifd + 134, 0, true);
  b.set(d, pix);
  return b;
}
function tiffIntact(b, w, h) {
  try {
    const px = b.slice(TIFF_PIX, TIFF_PIX + w * h * 4);
    return readBits(px, lastAll.length, (b) => bitPos(b, carriers(px))).every((v, i) => v === lastAll[i]);
  } catch (e) { return false; }
}
function tiffLoad(file) {
  return (async () => {
    const b = new Uint8Array(await file.arrayBuffer());
    if (b[0] !== 0x49 || b[1] !== 0x49 || b[2] !== 42) throw new Error("tiff");
    const v = new DataView(b.buffer), ifd = v.getUint32(4, true), n = v.getUint16(ifd, true);
    let w = 0, h = 0, off = 0, cnt = -1, spp = 3, strips = 1;
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12, tag = v.getUint16(e, true), typ = v.getUint16(e + 2, true), c2 = v.getUint32(e + 4, true);
      const val = typ === 3 ? v.getUint16(e + 8, true) : v.getUint32(e + 8, true);
      if (tag === 256) w = val;
      else if (tag === 257) h = val;
      else if (tag === 273) { off = val; strips = c2; }
      else if (tag === 277) spp = val;
      else if (tag === 279) cnt = val;
    }
    if (!w || !h || !off || strips !== 1 || (cnt >= 0 && cnt !== w * h * spp)) throw new Error("tiff");
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true }), id = x.createImageData(w, h), d = id.data;
    if (spp === 4) d.set(b.subarray(off, off + w * h * 4));
    else if (spp === 3) for (let i = 0, j = 0; i < w * h; i++) { d[j++] = b[off + i * 3]; d[j++] = b[off + i * 3 + 1]; d[j++] = b[off + i * 3 + 2]; d[j++] = 255; }
    else throw new Error("tiff");
    x.putImageData(id, 0, 0); c.op = opaqueOf(d);
    return c;
  })();
}
async function intact(blob) {
  try {
    const c = await loadImage(blob), px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    return readBits(px, lastAll.length, (b) => bitPos(b, carriers(px))).every((v, i) => v === lastAll[i]);
  } catch (e) { return false; }
}
// fichier à enregistrer : PNG par défaut (recommandé), ou extension d'origine
async function pack() {
  let ext = "png", blob = blobOut, note = "";
  if (fmt() === "orig" && KEEP.includes(origExt) && origExt !== "png") {
    ext = origExt;
    let real = null;
    if (ext === "bmp") real = bmpBlob(flatten(outCanvas));
    else if (ext === "webp") { const b = await new Promise((r) => outCanvas.toBlob(r, "image/webp", 1)); if (b && b.type === "image/webp") real = b; }
    if (ext === "tiff" || ext === "tif") { const b = tiffBytes(outCanvas); real = new Blob([b], { type: "image/tiff" }); if (tiffIntact(b, outCanvas.width, outCanvas.height)) blob = real; }
    else if (real && await intact(real)) blob = real;
    else if (LOSSY.includes(ext)) note = t("Le .{ext} perd des pixels à chaque enregistrement et détruirait ton message. Kryptik garde donc une vraie image PNG, simplement nommée .{ext}. Elle s’ouvre normalement, mais une appli qui la recompresse efface le message.", { ext });
    else note = t("Ton navigateur n’a pas pu encoder du .{ext} sans perte : le fichier est une image PNG nommée .{ext}.", { ext });
  }
  return { blob, ext, note };
}
function outName(ext) {
  let base = origName.replace(/\.[^.]+$/, "") || "image";
  if (document.querySelector("input[name=nm]:checked").value === "new") {
    const v = $("newname").value.trim().replace(/\.[a-z0-9]+$/i, "").replace(/[\\/:*?"<>|]/g, "_");
    if (v) base = v;
  }
  return base + "." + ext;
}
document.querySelectorAll("input[name=nm]").forEach((r) => r.onchange = () => {
  const n = document.querySelector("input[name=nm]:checked").value === "new";
  $("newname").disabled = !n; if (n) $("newname").focus();
});
$("dl").onclick = async () => {
  if (lastKind === "text") {
    if (!lastTextOut) return;
    const blob = new Blob([lastTextOut], { type: "text/plain;charset=utf-8" }), u = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = u; a.download = "message.txt"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    return;
  }
  if (!blobOut) return;
  const p = await pack(), u = URL.createObjectURL(p.blob), a = document.createElement("a");
  a.href = u; a.download = outName(p.ext); document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 4000);
  if (p.note) $("fmt-note").textContent = p.note;
};
$("cp").onclick = async () => {
  try { await navigator.clipboard.writeText(lastTextOut); }
  catch (e) { try { $("txt-out").select(); document.execCommand("copy"); } catch (e2) { /* ignoré */ } }
  const old = $("cp").textContent; $("cp").textContent = t("Copié !");
  setTimeout(() => { $("cp").textContent = old; }, 1500);
};
if (navigator.canShare && navigator.canShare({ files: [new File([""], "a.png", { type: "image/png" })] })) {
  shareSupported = true;
  $("sh").onclick = async () => {
    try {
      const p = await pack();
      if (p.note) $("fmt-note").textContent = p.note;
      await navigator.share({ files: [new File([p.blob], outName(p.ext), { type: p.blob.type })], title: "Kryptik" });
    } catch (e) { /* annulé */ }
  };
}

$("del-h").onclick = () => {
  if (imgH) { try { imgH.getContext("2d").clearRect(0, 0, imgH.width, imgH.height); } catch (e) {} }
  imgH = null; blobOut = null; outCanvas = null; lastAll = null;
  origExt = ""; origName = "image"; showDiff = false;
  const im = $("res"); if (im.src) URL.revokeObjectURL(im.src);
  im.removeAttribute("src"); im.hidden = true;
  const df = $("diff"); df.getContext("2d").clearRect(0, 0, df.width, df.height); df.hidden = true;
  $("file-h").value = ""; $("name-h").textContent = t(K_H);
  $("out-h").hidden = true; $("del-h").hidden = true; $("stats").textContent = "";
  fmtUi(); refreshHide();
};

$("gen").onclick = async function () {
  const m = $("gen-msg"); m.textContent = "";
  this.disabled = true;
  await ensurePgp();
  if (!window.openpgp) { m.textContent = t("La bibliothèque PGP n’a pas pu se charger."); this.disabled = false; return; }
  m.textContent = t("Génération en cours…");
  try {
    const k = await openpgp.generateKey({ type: "ecc", curve: "curve25519", userIDs: [{ name: "Kryptik" }], format: "armored" });
    $("pgp-priv").value = k.privateKey; $("pgp-pass").value = ""; $("gen-pub").value = k.publicKey;
    $("gen-box").hidden = false; m.textContent = t("Paire de clés générée."); refreshHide();
  } catch (e) { m.textContent = t("Échec de la génération."); }
  this.disabled = false;
};

// sélection support
function supR() { return document.querySelector("input[name=sup-r]:checked").value; }
function updateSupR() {
  const s = supR();
  $("sup-r-image-box").hidden = s !== "image";
  $("sup-r-text-box").hidden = s === "image";
  $("drop-txt-file-box").hidden = s !== "words";
  $("del-r").hidden = s === "image" ? !imgR : true;
  $("go-r").disabled = s === "image" ? !imgR : !$("txt-in").value.trim();
  $("out-r").hidden = true;
}
document.querySelectorAll("input[name=sup-r]").forEach((r) => r.onchange = updateSupR);
$("txt-in").oninput = updateSupR;
wireTextDrop("drop-txt-file-box", "file-txt", "name-txt-file", (txt) => { $("txt-in").value = txt; txtFileLoaded = true; updateSupR(); });
wireTextDrop("drop-pgp-pub", "file-pgp-pub", "name-pgp-pub", (txt) => { $("pgp-pub").value = txt.trim(); pgpPubFileLoaded = true; });
wireTextDrop("drop-pgp-dec-priv", "file-pgp-dec-priv", "name-pgp-dec-priv", (txt) => { $("pgp-dec-priv").value = txt.trim(); pgpDecPrivFileLoaded = true; });

// révéler
wire("drop-r", "file-r", "name-r", (c) => { imgR = c; $("del-r").hidden = !c; $("go-r").disabled = !c; $("out-r").hidden = true; });
$("del-r").onclick = () => {
  if (imgR) { try { imgR.getContext("2d").clearRect(0, 0, imgR.width, imgR.height); } catch (e) {} }
  imgR = null; $("file-r").value = ""; $("name-r").textContent = t(K_R);
  $("go-r").disabled = true; $("del-r").hidden = true; $("out-r").hidden = true;
  $("txt").textContent = ""; $("sr").textContent = ""; $("sig-res").textContent = "";
  revealedFile = null; $("file-r-box").hidden = true;
  lastRevealedText = ""; $("cp-r-box").hidden = true;
};

async function verify(m, s) {
  await ensurePgp();
  if (!window.openpgp) return t("Message signé en PGP, mais la bibliothèque n’a pas pu se charger pour vérifier.");
  const sg = await openpgp.readSignature({ armoredSignature: s });
  const id = sg.getSigningKeyIDs()[0].toHex().toUpperCase(), pub = $("pgp-pub").value.trim();
  if (!pub) return t("Message signé par la clé {id}. Colle la clé publique de l’expéditeur (menu ci-dessus) puis relance pour vérifier.", { id });
  let k;
  try { k = await openpgp.readKey({ armoredKey: pub }); } catch (e) { return t("Clé publique illisible : signature non vérifiée."); }
  const r = await openpgp.verify({ message: await openpgp.createMessage({ text: m }), signature: sg, verificationKeys: k });
  try { await r.signatures[0].verified; return t("Signature valide (clé {id}).", { id }); }
  catch (e) { return t("Signature invalide, ou clé qui ne correspond pas ({id}).", { id }); }
}

$("dl-r").onclick = () => {
  if (!revealedFile) return;
  const blob = new Blob([revealedFile.data], { type: revealedFile.mime || "application/octet-stream" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = revealedFile.name || "fichier"; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$("cp-r").onclick = async () => {
  if (!lastRevealedText) return;
  try { await navigator.clipboard.writeText(lastRevealedText); }
  catch (e) { try { const r = document.createRange(); r.selectNodeContents($("sr")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); document.execCommand("copy"); sel.removeAllRanges(); } catch (e2) { /* ignoré */ } }
  const old = $("cp-r").textContent; $("cp-r").textContent = t("Copié !");
  setTimeout(() => { $("cp-r").textContent = old; }, 1500);
};
$("go-r").onclick = async () => {
  const out = $("out-r"), pre = $("txt");
  out.classList.remove("err"); out.hidden = false; $("sig-res").textContent = ""; $("file-r-box").hidden = true; revealedFile = null;
  $("cp-r-box").hidden = true; lastRevealedText = "";
  try {
    const s = supR();
    let buf, noMsg, corrupt;
    if (s === "image") {
      const px = imgR.getContext("2d").getImageData(0, 0, imgR.width, imgR.height).data;
      const rk = $("rk-r").value.trim();
      noMsg = t("Aucun message trouvé. L’image a peut-être été compressée ou modifiée depuis.");
      corrupt = t("Données corrompues : l’image a probablement été recompressée.");
      let r;
      try {
        r = await pxCall("extract", { buffer: px.buffer, rk }, [px.buffer]);
      } catch (code) {
        if (code === "NO_MESSAGE") throw new Error(noMsg);
        if (code === "CORRUPT") throw new Error(corrupt);
        if (code === "NEED_KEY") throw new Error(t("Ce message répartit ses pixels selon une clé : indique la clé de répartition utilisée pour le cacher."));
        throw new Error(String(code));
      }
      buf = concat([new Uint8Array(r.header), new Uint8Array(r.data)]);
    } else {
      noMsg = t("Aucun message trouvé dans ce texte.");
      corrupt = t("Données corrompues : le texte a probablement été modifié.");
      buf = s === "words" ? wordsToBits($("txt-in").value) : invisDecode($("txt-in").value);
    }
    const res = await parsePayload(buf, noMsg, corrupt);
    if (res.file) {
      revealedFile = res.file;
      const desc = t("Fichier récupéré : {name} ({size}).", { name: res.file.name, size: formatSize(res.file.data.length) });
      $("sr").textContent = desc; scramble(pre, desc, Math.min(1800, 400 + desc.length * 12));
      $("file-r-box").hidden = false;
    } else {
      const { txt, note } = res;
      $("sr").textContent = txt; scramble(pre, txt, Math.min(1800, 400 + txt.length * 12)); $("sig-res").textContent = note;
      lastRevealedText = txt; $("cp-r-box").hidden = false;
    }
  } catch (e) { out.classList.add("err"); pre.textContent = e.message; $("sr").textContent = e.message; }
};

// purge données sensibles
const SENSITIVE = ["msg", "pw-h", "pw-h-confirm", "pgp-priv", "pgp-pass", "gen-pub", "pgp-enc-pub", "pgp-pub", "pgp-dec-priv", "pgp-dec-pass", "pw-r", "rk-h", "rk-r", "newname", "cover-h", "txt-in", "txt-out", "file-msg", "file-txt", "file-pgp-priv", "file-pgp-enc-pub", "file-pgp-pub", "file-pgp-dec-priv", "file-to-hide"];
function wipeAll() {
  SENSITIVE.forEach((id) => { const e = $(id); if (e) e.value = ""; });
  if (!$("del-h").hidden) $("del-h").onclick();
  if (!$("del-r").hidden) $("del-r").onclick();
  $("gen-box").hidden = true; $("gen-msg").textContent = ""; $("cap").textContent = "";
  imgH = imgR = blobOut = outCanvas = null; lastAll = null; origExt = ""; showDiff = false;
  lastKind = null; lastTextOut = ""; $("txt-out-box").hidden = true; $("cp").hidden = true;
  msgFileLoaded = false; txtFileLoaded = false;
  pgpPrivFileLoaded = false; pgpEncPubFileLoaded = false; pgpPubFileLoaded = false; pgpDecPrivFileLoaded = false;
  $("name-msg-file").textContent = t(K_FILE_MSG); $("name-txt-file").textContent = t(K_FILE_TXT);
  $("name-pgp-priv").textContent = t(K_FILE_PGP); $("name-pgp-enc-pub").textContent = t(K_FILE_PGP);
  $("name-pgp-pub").textContent = t(K_FILE_PGP); $("name-pgp-dec-priv").textContent = t(K_FILE_PGP);
  setHideFile(null); revealedFile = null; $("file-r-box").hidden = true;
  $("pw-h-confirm-wrap").hidden = true; $("pw-confirm-err").hidden = true;
  lastRevealedText = ""; $("cp-r-box").hidden = true;
}
function maybeWipe() {
  if (!window.KRYPTIK_SETTINGS || window.KRYPTIK_SETTINGS.wipeOnLeave()) wipeAll();
}
addEventListener("pagehide", maybeWipe);
addEventListener("beforeunload", maybeWipe);
addEventListener("pageshow", maybeWipe);
maybeWipe();

// textes pilotés par le JS
function renderTexts() {
  $("tag").textContent = t(TAGS[tagIdx]);
  if (!imgH) $("name-h").textContent = t(K_H);
  if (!imgR) $("name-r").textContent = t(K_R);
  if (!msgFileLoaded) $("name-msg-file").textContent = t(K_FILE_MSG);
  if (!txtFileLoaded) $("name-txt-file").textContent = t(K_FILE_TXT);
  if (!pgpPrivFileLoaded) $("name-pgp-priv").textContent = t(K_FILE_PGP);
  if (!pgpEncPubFileLoaded) $("name-pgp-enc-pub").textContent = t(K_FILE_PGP);
  if (!pgpPubFileLoaded) $("name-pgp-pub").textContent = t(K_FILE_PGP);
  if (!pgpDecPrivFileLoaded) $("name-pgp-dec-priv").textContent = t(K_FILE_PGP);
  if (!hideFile) $("name-file-to-hide").textContent = t(K_FILE_TO_HIDE);
  const s = supH(); $("sup-h-note").textContent = s === "image" ? "" : t(SUP_NOTE[s]);
  refreshHide(); fmtUi(); setTg();
}
renderTexts();
I18N.onChange(renderTexts);
})();