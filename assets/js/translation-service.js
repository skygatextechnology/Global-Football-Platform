const LANG_KEY = "gfp_lang";
let activeDict = {};

export function getSavedLanguage(fallback = "en") {
  return localStorage.getItem(LANG_KEY) || fallback;
}

export async function loadLanguage(lang = "en", { version = "" } = {}) {
  try {
    const suffix = version ? `?v=${encodeURIComponent(version)}` : "";
    const res = await fetch(`./assets/locales/${lang}.json${suffix}`);
    if (!res.ok) throw new Error(`Missing locale: ${lang}`);
    activeDict = await res.json();
    localStorage.setItem(LANG_KEY, lang);

    const isRTL = lang === "ar";
    document.documentElement.setAttribute("lang", lang);
    document.documentElement.setAttribute("dir", isRTL ? "rtl" : "ltr");

    applyTranslations();
  } catch (err) {
    console.error("Translation load error:", err);
  }
}

export function t(key, fallback = "") {
  return activeDict[key] || fallback || key;
}

export function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (activeDict[key]) el.textContent = activeDict[key];
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (activeDict[key]) el.setAttribute("placeholder", activeDict[key]);
  });
}