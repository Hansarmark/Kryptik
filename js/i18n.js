/* Samiz (d'après Kryptik) — © 2026 Hansarmark — Apache-2.0
   Traductions : français langue source ; les autres langues viennent de
   locales/<code>.po, converties en public/locales/<code>.json par tools/po2json.py */
(function () {
  "use strict";
  const KEY = "samiz-lang", ATTRS = ["placeholder", "aria-label", "alt", "title"];
  let dict = {}, lang = "fr";
  const subs = [];
  const t = (s, v) => String(dict[s] || s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v) ? v[k] : m);

  function apply() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll("[data-i18n-html]").forEach((el) => { if (el._k === undefined) el._k = el.innerHTML; el.innerHTML = t(el._k); });
    ATTRS.forEach((a) => document.querySelectorAll("[data-i18n-" + a + "]").forEach((el) => {
      el.setAttribute(a, t(el.getAttribute("data-i18n-" + a)));
    }));
    const s = document.getElementById("lang"); if (s) s.value = lang;
    subs.forEach((f) => f());
  }

  async function setLang(l) {
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l)) { dict = {}; lang = "fr"; apply(); return; }
    try {
      dict = l === "fr" ? {} : await (await fetch("locales/" + l + ".json")).json();
      lang = l;
    } catch (e) { dict = {}; lang = "fr"; }
    try { localStorage.setItem(KEY, lang); } catch (e) { /* stockage indisponible */ }
    apply();
  }

  async function init() {
    let list = {};
    try { list = await (await fetch("locales/languages.json")).json(); } catch (e) { /* aucune traduction */ }
    const codes = Object.keys(list), box = document.getElementById("lang-box"), sel = document.getElementById("lang");
    if (!sel) return; // le sélecteur reste affiché même sans traduction : Français seul, au minimum
    [["fr", "Français"]].concat(codes.map((c) => [c, list[c]])).forEach((p) => {
      const o = document.createElement("option"); o.value = p[0]; o.textContent = p[1]; sel.appendChild(o);
    });
    box.hidden = false;
    sel.onchange = () => setLang(sel.value);
    let want = "fr";
    try { want = localStorage.getItem(KEY) || ""; } catch (e) { /* ignoré */ }
    if (!want) want = navigator.language.slice(0, 2).toLowerCase();
    setLang(want === "fr" || codes.includes(want) ? want : "fr");
  }

  window.I18N = { t, lang: () => lang, onChange: (f) => subs.push(f) };
  init();
})();