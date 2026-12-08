/* Kryptik — © 2026 Hansarmark — Apache-2.0
   Éléments communs aux pages */
(function () {
  "use strict";
  const N_ = (s) => s;
  const page = document.body.getAttribute("data-page") || "";
  const NAV = [["index.html", "app", N_("Outil")], ["docs.html", "docs", N_("Documentation")], ["credits.html", "credits", N_("Crédits")]];

  const brand =
    '<a class="brand" href="index.html">' +
      '<img class="logo" src="favicon.svg" width="44" height="44" alt="">' +
      '<span><span class="brand-name">Kryptik</span>' +
      '<small data-i18n="' + N_("stéganographie · 100 % local") + '">' + N_("stéganographie · 100 % local") + "</small></span>" +
    "</a>";

  const links = NAV.map(([href, id, label]) =>
    '<a href="' + href + '"' + (page === id ? ' aria-current="page"' : "") + ' data-i18n="' + label + '">' + label + "</a>"
  ).join("");

  const html =
    '<header class="topbar">' + brand +
      '<button type="button" class="burger" aria-controls="sidebar" aria-expanded="false" ' +
        'aria-label="' + N_("Menu") + '" data-i18n-aria-label="' + N_("Menu") + '"><span></span><span></span><span></span></button>' +
    "</header>" +
    '<aside class="sidebar" id="sidebar">' + brand +
      '<nav aria-label="' + N_("Navigation principale") + '" data-i18n-aria-label="' + N_("Navigation principale") + '"><div class="links">' + links + "</div></nav>" +
      '<div class="side-settings">' +
        '<details class="settings" id="settings-box" hidden>' +
          '<summary aria-label="' + N_("Réglages") + '" data-i18n-aria-label="' + N_("Réglages") + '" title="' + N_("Réglages") + '" data-i18n-title="' + N_("Réglages") + '"><img src="assets/setting.svg" alt="" width="22" height="22"></summary>' +
          '<div class="settings-panel">' +
            '<label class="opt"><input type="checkbox" id="wipe-on-leave" checked> <span data-i18n="' + N_("Tout effacer en quittant la page") + '">' + N_("Tout effacer en quittant la page") + "</span></label>" +
            '<p class="hint" data-i18n="' + N_("Recommandé : vide le message, les mots de passe, les clés, l’image et les textes en fermant l’onglet ou en changeant de page.") + '">' + N_("Recommandé : vide le message, les mots de passe, les clés, l’image et les textes en fermant l’onglet ou en changeant de page.") + "</p>" +
          "</div>" +
        "</details>" +
        '<label class="lang" id="lang-box" hidden><span data-i18n="' + N_("Langue") + '">' + N_("Langue") + '</span> <select id="lang"></select></label>' +
      "</div>" +
    "</aside>" +
    '<div class="scrim" id="scrim"></div>';

  const ph = document.getElementById("site-nav");
  if (ph) { ph.insertAdjacentHTML("beforebegin", html); ph.remove(); }

  const foot = document.getElementById("site-footer");
  if (foot) {
    foot.className = "site-footer";
    foot.innerHTML =
      '<p>© 2026 Hansarmark · <span data-i18n="' + N_("Licence") + '">' + N_("Licence") + '</span> <a href="LICENSE.txt">Apache-2.0</a> · ' +
      '<a href="credits.html"' + (page === "credits" ? ' aria-current="page"' : "") + ' data-i18n="' + N_("Crédits") + '">' + N_("Crédits") + "</a></p>";
  }

  /* menu burger sur mobile */
  const btn = document.querySelector(".burger");
  const scrim = document.getElementById("scrim");
  const desktop = matchMedia("(min-width: 900px)");
  function setOpen(open) {
    document.body.classList.toggle("nav-open", open);
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  if (btn) btn.addEventListener("click", () => setOpen(!document.body.classList.contains("nav-open")));
  if (scrim) scrim.addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("nav-open")) { setOpen(false); if (btn) btn.focus(); }
  });
  document.querySelectorAll(".sidebar nav a").forEach((a) => a.addEventListener("click", () => setOpen(false)));
  const onResize = () => { if (desktop.matches) setOpen(false); };
  if (desktop.addEventListener) desktop.addEventListener("change", onResize);
  else if (desktop.addListener) desktop.addListener(onResize);

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () { /* hors ligne indisponible */ });
})();