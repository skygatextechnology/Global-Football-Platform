const button = document.createElement("button");
button.type = "button";
button.className = "back-to-top";
button.textContent = "↑";
button.hidden = true;

const labels = {
  en: "Back to top",
  ar: "العودة إلى الأعلى",
  fr: "Retour en haut",
  de: "Zurück nach oben"
};

function updateLabel() {
  const label = labels[document.documentElement.lang] || labels.en;
  button.setAttribute("aria-label", label);
  button.title = label;
}

function updateVisibility() {
  button.hidden = window.scrollY <= window.innerHeight * 2;
}

button.addEventListener("click", () => {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
});

document.body.appendChild(button);
updateLabel();
updateVisibility();
new MutationObserver(updateLabel).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ["lang"]
});
window.addEventListener("scroll", updateVisibility, { passive: true });
window.addEventListener("resize", updateVisibility);
