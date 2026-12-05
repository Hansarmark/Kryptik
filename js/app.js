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
const K_H = N_("Dépose une image ici, ou touche pour en choisir une");
const K_R = N_("Dépose l’image reçue ici, ou touche pour la choisir");
const TAGS = [N_("Chuchote dans les pixels."), N_("Ton secret, déguisé en photo."), N_("Rien à signaler sur cette image."),
  N_("Un message, zéro indice."), N_("Les pixels savent tenir leur langue.")];
const tagIdx = Math.floor(Math.random() * TAGS.length);
const SUP_NOTE = {
  words: N_("Une suite de mots ordinaires qui n’a aucun sens à la lecture : passe les filtres automatiques et un simple coup d’œil, pas quelqu’un qui la lit vraiment. Même un message court demande plus de 130 mots."),
  invisible: N_("Des caractères invisibles glissés dans un texte que tu écris, qui paraît inchangé. Plus faible : convient à une note ou un document, pas à un texte que quelqu’un va vérifier de près.")
};
let imgH = null, imgR = null, blobOut = null, origName = "image", origExt = "", outCanvas = null, lastAll = null, showDiff = false;
let lastKind = null, lastTextOut = "", shareSupported = false;

//  petits amusements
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

// modes et mots de passe
function mode(hide) {
  $("p-hide").hidden = !hide; $("p-reveal").hidden = hide;
  $("t-hide").setAttribute("aria-pressed", hide); $("t-reveal").setAttribute("aria-pressed", !hide);
}
$("t-hide").onclick = () => mode(true);
$("t-reveal").onclick = () => mode(false);
document.querySelectorAll(".show-pw").forEach((c) => {
  c.onchange = () => { $(c.dataset.target).type = c.checked ? "text" : "password"; };
});

// images
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext("2d", { willReadFrequently: true });
      // Copie exacte des pixels (globalCompositeOperation "copy") : la transparence
      // et les couleurs des pixels semi-transparents sont conservées telles quelles,
      // sans fond blanc ni composition alpha qui écraserait le message.
      x.globalCompositeOperation = "copy";
      x.drawImage(im, 0, 0);
      c.op = opaqueOf(x.getImageData(0, 0, c.width, c.height).data);
      URL.revokeObjectURL(url); res(c);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      // Certains navigateurs ne décodent pas le TIFF car ils sont chiants, faire lire variante à la main.
      tiffLoad(file).then(res, () => rej(new Error(t("Image illisible."))));
    };
    im.src = url;
  });
}
// Porteurs : seuls les pixels totalement opaques (alpha = 255) transportent des bits
// Un pixel transparent ou semi-transparent perd son RGB au passage canvas/encodeur :
// y écrire détruit le message, don on saute à l'écriture comme à la lecture.
const opaqueOf = (px) => { let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] === 255) n++; return n; };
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

// crypto et bits
const concat = (arr) => { const o = new Uint8Array(arr.reduce((n, a) => n + a.length, 0)); let p = 0; arr.forEach((a) => { o.set(a, p); p += a.length; }); return o; };
async function key(pw, salt) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  // 600 000 itérations (recommandation OWASP 2023) : ~4× plus coûteux pour un attaquant.
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
// idx : liste des positions (octets RGBA) des pixels opaques, un bit -> canal 0..2.
const carriers = (px) => { const idx = []; for (let i = 0; i < px.length; i += 4) if (px[i + 3] === 255) idx.push(i); return idx; };
const bitPos = (bit, idx) => idx[bit / 3 | 0] + bit % 3;
function writeBytes(px, bytes, idx) {
  for (let i = 0; i < bytes.length; i++) for (let k = 0; k < 8; k++) {
    const p = bitPos(i * 8 + k, idx); px[p] = (px[p] & 0xFE) | ((bytes[i] >> (7 - k)) & 1);
  }
}
function readBytes(px, start, n, idx) {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 8; k++) v = (v << 1) | (px[bitPos((start + i) * 8 + k, idx)] & 1); out[i] = v; }
  return out;
}

// Charge utile : commune à tous les supports (image, mots, invisible)
// Construit l'en-tête KRY1 + drapeaux + longueur + données (chiffrées et/ou signées).
async function buildPayload(msg, pw, sk, passphrase) {
  let flags = 0, data;
  if (sk) {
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
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(pw, salt), data));
    data = concat([salt, iv, ct]); flags |= 1;
  }
  const n = data.length;
  return concat([new Uint8Array([...MAGIC, flags, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]), data]);
}
// Lit l'en-tête KRY1, déchiffre et vérifie la signature si besoin. buf peut contenir
// un bourrage après les données utiles (support « Mots ») : on ne lit que les n octets annoncés.
async function parsePayload(buf, noMsg, corrupt) {
  if (buf.length < HEAD || MAGIC.some((v, i) => buf[i] !== v)) throw new Error(noMsg);
  const n = ((buf[5] << 24) | (buf[6] << 16) | (buf[7] << 8) | buf[8]) >>> 0;
  if (n > buf.length - HEAD) throw new Error(corrupt);
  const flags = buf[4], p = buf.slice(HEAD, HEAD + n);
  let txt, note = "";
  if (flags & 1) {
    const pw = $("pw-r").value;
    if (!pw) throw new Error(t("Ce message est chiffré : saisis le mot de passe."));
    try { txt = dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: p.slice(16, 28) }, await key(pw, p.slice(0, 16)), p.slice(28))); }
    catch (e) { throw new Error(t("Mot de passe incorrect.")); }
  } else txt = dec.decode(p);
  if (flags & 2) { const o = JSON.parse(txt); txt = o.m; note = await verify(o.m, o.s); }
  return { txt, note };
}

// Support « Mots » : encode la charge utile en suite de mots ordinaires
// Liste de 2048 mots (public/js/wordlist.js) : 11 bits par mot. Un bourrage aléatoire
// porte toujours la sortie à au moins MIN_WORDS mots, pour qu'un message court ne se
// distingue pas d'un plus long une fois rendu en mots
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

// Support « Caractères invisibles » : glisse la charge utile dans un texte porteur
const ZW0 = "​", ZW1 = "‌"; // espace de largeur nulle = 0, liant de largeur nulle absent = 1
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

// Sélection du support (Cacher)
function supH() { return document.querySelector("input[name=sup-h]:checked").value; }
function updateSupH() {
  const s = supH();
  $("sup-h-image-box").hidden = s !== "image";
  $("sup-h-invis-box").hidden = s !== "invisible";
  $("del-h").hidden = s === "image" ? !imgH : true;
  $("sup-h-note").textContent = s === "image" ? "" : t(SUP_NOTE[s]);
  $("out-h").hidden = true;
  refreshHide();
}
document.querySelectorAll("input[name=sup-h]").forEach((r) => r.onchange = updateSupH);

// Cacher
for (let i = 0; i < METER; i++) $("meter").appendChild(document.createElement("i"));
function setMeter(r) {
  const n = r > 0 ? Math.min(METER, Math.ceil(r * METER)) : 0;
  Array.from($("meter").children).forEach((b, i) => b.className = i < n ? "on" : "");
  $("meter").classList.toggle("bad", r > 1);
}
function refreshHide() {
  const s = supH(), len = enc.encode($("msg").value).length, cap = $("cap"), go = $("go-h");
  const pwOn = !!$("pw-h").value, pgpOn = !!$("pgp-priv").value.trim();
  if (s === "image") {
    if (!imgH) { cap.textContent = t("Choisis d’abord une image."); cap.classList.remove("bad"); setMeter(0); go.disabled = true; return; }
    const max = capacity(imgH.op), need = len + (pwOn ? 44 : 0) + (pgpOn ? 900 : 0), bad = need > max;
    cap.textContent = bad ? t("Trop long : {need} octets pour {max} disponibles.", { need, max }) : t("{n} octets sur {max} disponibles.", { n: len, max });
    cap.classList.toggle("bad", bad); setMeter(need / max); go.disabled = bad || len === 0;
    return;
  }
  setMeter(0); cap.classList.remove("bad");
  if (s === "words") {
    const need = HEAD + len + (pwOn ? 44 : 0) + (pgpOn ? 900 : 0);
    cap.textContent = t("{n} mots environ.", { n: wordsNeeded(need) });
    go.disabled = len === 0;
    return;
  }
  // invisible
  if (!$("cover-h").value.trim()) { cap.textContent = t("Écris d’abord un texte porteur."); go.disabled = true; return; }
  cap.textContent = ""; go.disabled = len === 0;
}
wire("drop-h", "file-h", "name-h", (c, fn) => {
  imgH = c; origName = fn || "image";
  origExt = ((/\.([a-z0-9]+)$/i.exec(fn || "") || [])[1] || "").toLowerCase();
  $("del-h").hidden = !c; $("out-h").hidden = true; fmtUi(); refreshHide();
});
["msg", "pw-h", "pgp-priv", "cover-h"].forEach((id) => $(id).oninput = refreshHide);

function drawDiff(a, b, w, h) {
  const c = $("diff"); c.width = w; c.height = h;
  const x = c.getContext("2d"), d = x.createImageData(w, h); let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    const ch = a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2];
    if (ch) { n++; d.data.set([255, 70, 70, 255], i); } else d.data.set([a[i], a[i + 1], a[i + 2], 60], i);
  }
  x.putImageData(d, 0, 0);
  const L = I18N.lang(), f = (v) => v.toLocaleString(L);
  const pct = (100 * n / (w * h)).toLocaleString(L, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  $("stats").textContent = t("{n} pixels modifiés sur {total} ({pct} %). À l’œil, impossible de les repérer.", { n: f(n), total: f(w * h), pct });
}

async function hideInImage(all, out) {
  const id = imgH.getContext("2d").getImageData(0, 0, imgH.width, imgH.height), orig = new Uint8ClampedArray(id.data);
  const idx = carriers(id.data);
  if (all.length * 8 > idx.length * 3) throw new Error(t("Message trop long pour cette image."));
  writeBytes(id.data, all, idx);
  const o = document.createElement("canvas"); o.width = imgH.width; o.height = imgH.height;
  o.getContext("2d").putImageData(id, 0, 0); outCanvas = o; lastAll = all; lastKind = "image";
  blobOut = await new Promise((r) => o.toBlob(r, "image/png"));
  const im = $("res"); if (im.src) URL.revokeObjectURL(im.src);
  im.src = URL.createObjectURL(blobOut);
  drawDiff(orig, id.data, o.width, o.height);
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
    const msg = $("msg").value, pw = $("pw-h").value, sk = $("pgp-priv").value.trim();
    const all = await buildPayload(msg, pw, sk, $("pgp-pass").value);
    if (s === "image") {
      await hideInImage(all, out);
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

// Aplatit sur fond blanc : BMP 24 bits n'a pas de couche alpha, il faut bien choisir une couleur.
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
// vu que TIFF est chiant : encodeur/décodeur maison (non compressé, RGBA)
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
    return readBytes(px, 0, lastAll.length, carriers(px)).every((v, i) => v === lastAll[i]);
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
    return readBytes(px, 0, lastAll.length, carriers(px)).every((v, i) => v === lastAll[i]);
  } catch (e) { return false; }
}
// Renvoie le fichier à enregistrer : PNG par défaut, ou l'extension d'origine, auriques et périls
async function pack() {
  let ext = "png", blob = blobOut, note = "";
  if (fmt() === "orig" && KEEP.includes(origExt) && origExt !== "png") {
    ext = origExt;
    let real = null;
    if (ext === "bmp") real = bmpBlob(flatten(outCanvas));
    else if (ext === "webp") { const b = await new Promise((r) => outCanvas.toBlob(r, "image/webp", 1)); if (b && b.type === "image/webp") real = b; }
    if (ext === "tiff" || ext === "tif") { const b = tiffBytes(outCanvas); real = new Blob([b], { type: "image/tiff" }); if (tiffIntact(b, outCanvas.width, outCanvas.height)) blob = real; }
    else if (real && await intact(real)) blob = real;
    else if (!LOSSY.includes(ext)) note = t("Ton navigateur n’a pas pu encoder du .{ext} sans perte : le fichier est une image PNG nommée .{ext}.", { ext });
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
    try { const p = await pack(); await navigator.share({ files: [new File([p.blob], outName(p.ext), { type: p.blob.type })], title: "Kryptik" }); } catch (e) { /* annulé */ }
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
  if (!window.openpgp) { m.textContent = t("La bibliothèque PGP n’a pas pu se charger."); return; }
  this.disabled = true; m.textContent = t("Génération en cours…");
  try {
    const k = await openpgp.generateKey({ type: "ecc", curve: "curve25519", userIDs: [{ name: "Kryptik" }], format: "armored" });
    $("pgp-priv").value = k.privateKey; $("pgp-pass").value = ""; $("gen-pub").value = k.publicKey;
    $("gen-box").hidden = false; m.textContent = t("Paire de clés générée."); refreshHide();
  } catch (e) { m.textContent = t("Échec de la génération."); }
  this.disabled = false;
};

// Sélection du support (Révéler)
function supR() { return document.querySelector("input[name=sup-r]:checked").value; }
function updateSupR() {
  const s = supR();
  $("sup-r-image-box").hidden = s !== "image";
  $("sup-r-text-box").hidden = s === "image";
  $("del-r").hidden = s === "image" ? !imgR : true;
  $("go-r").disabled = s === "image" ? !imgR : !$("txt-in").value.trim();
  $("out-r").hidden = true;
}
document.querySelectorAll("input[name=sup-r]").forEach((r) => r.onchange = updateSupR);
$("txt-in").oninput = updateSupR;

// Révéler
wire("drop-r", "file-r", "name-r", (c) => { imgR = c; $("del-r").hidden = !c; $("go-r").disabled = !c; $("out-r").hidden = true; });
$("del-r").onclick = () => {
  if (imgR) { try { imgR.getContext("2d").clearRect(0, 0, imgR.width, imgR.height); } catch (e) {} }
  imgR = null; $("file-r").value = ""; $("name-r").textContent = t(K_R);
  $("go-r").disabled = true; $("del-r").hidden = true; $("out-r").hidden = true;
  $("txt").textContent = ""; $("sr").textContent = ""; $("sig-res").textContent = "";
};

async function verify(m, s) {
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

$("go-r").onclick = async () => {
  const out = $("out-r"), pre = $("txt");
  out.classList.remove("err"); out.hidden = false; $("sig-res").textContent = "";
  try {
    const s = supR();
    let buf, noMsg, corrupt;
    if (s === "image") {
      const px = imgR.getContext("2d").getImageData(0, 0, imgR.width, imgR.height).data, idx = carriers(px);
      const total = Math.floor(idx.length * 3 / 8);
      noMsg = t("Aucun message trouvé. L’image a peut-être été compressée ou modifiée depuis.");
      corrupt = t("Données corrompues : l’image a probablement été recompressée.");
      if (total < HEAD) throw new Error(noMsg);
      const h = readBytes(px, 0, HEAD, idx);
      if (MAGIC.some((v, i) => h[i] !== v)) throw new Error(noMsg);
      const n = ((h[5] << 24) | (h[6] << 16) | (h[7] << 8) | h[8]) >>> 0;
      if (n > total - HEAD) throw new Error(corrupt);
      buf = concat([h, readBytes(px, HEAD, n, idx)]);
    } else {
      noMsg = t("Aucun message trouvé dans ce texte.");
      corrupt = t("Données corrompues : le texte a probablement été modifié.");
      buf = s === "words" ? wordsToBits($("txt-in").value) : invisDecode($("txt-in").value);
    }
    const { txt, note } = await parsePayload(buf, noMsg, corrupt);
    $("sr").textContent = txt; scramble(pre, txt, Math.min(1800, 400 + txt.length * 12)); $("sig-res").textContent = note;
  } catch (e) { out.classList.add("err"); pre.textContent = e.message; $("sr").textContent = e.message; }
};

// Purge des données sensibles, à corriger encore
// Efface tout ce qui a été saisi ou chargé : champs, clés, images, canvas, blob, textes.
// Déclenché à la fermeture de l'onglet (pagehide/beforeunload) et au chargement,
// pour neutraliser la restauration de session du navigateur.
const SENSITIVE = ["msg", "pw-h", "pgp-priv", "pgp-pass", "gen-pub", "pgp-pub", "pw-r", "newname", "cover-h", "txt-in", "txt-out"];
function wipeAll() {
  SENSITIVE.forEach((id) => { const e = $(id); if (e) e.value = ""; });
  if (!$("del-h").hidden) $("del-h").onclick();
  if (!$("del-r").hidden) $("del-r").onclick();
  $("gen-box").hidden = true; $("gen-msg").textContent = ""; $("cap").textContent = "";
  imgH = imgR = blobOut = outCanvas = null; lastAll = null; origExt = ""; showDiff = false;
  lastKind = null; lastTextOut = ""; $("txt-out-box").hidden = true; $("cp").hidden = true;
}
addEventListener("pagehide", wipeAll);
addEventListener("beforeunload", wipeAll);
wipeAll(); // au chargement : contre la restauration de session du navigateur

// Textes pilotés par le JS (rappelés à chaque changement de langue)
function renderTexts() {
  $("tag").textContent = t(TAGS[tagIdx]);
  if (!imgH) $("name-h").textContent = t(K_H);
  if (!imgR) $("name-r").textContent = t(K_R);
  const s = supH(); $("sup-h-note").textContent = s === "image" ? "" : t(SUP_NOTE[s]);
  refreshHide(); fmtUi(); setTg();
}
renderTexts();
I18N.onChange(renderTexts);
})();