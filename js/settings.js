/* Kryptik — © 2026 Hansarmark — Apache-2.0
   Réglages */
(function () {
  "use strict";
  const KEY = "kryptik-wipe-on-leave";

  function wipeOnLeave() {
    try { return localStorage.getItem(KEY) !== "0"; } catch (e) { return true; } // par défaut : activé
  }
  function setWipeOnLeave(v) {
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch (e) { /* stockage indisponible */ }
  }

  function init() {
    const box = document.getElementById("settings-box"), chk = document.getElementById("wipe-on-leave");
    if (!box || !chk) return;
    box.hidden = false;
    chk.checked = wipeOnLeave();
    chk.onchange = () => setWipeOnLeave(chk.checked);
  }

  window.KRYPTIK_SETTINGS = { wipeOnLeave };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();