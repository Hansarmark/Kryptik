/* Kryptik — © 2026 Hansarmark — Apache-2.0 */
(function () {
  "use strict";
  if (!("IntersectionObserver" in window)) return;
  const links = Array.from(document.querySelectorAll(".toc a")), byId = {};
  links.forEach((a) => { byId[a.hash.slice(1)] = a; });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      links.forEach((a) => a.removeAttribute("aria-current"));
      byId[e.target.id].setAttribute("aria-current", "true");
    });
  }, { rootMargin: "-15% 0px -70% 0px" });
  document.querySelectorAll(".prose section").forEach((s) => io.observe(s));
})();