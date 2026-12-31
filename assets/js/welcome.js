import { getSavedLanguage, loadLanguage } from "./translation-service.js?v=welcome-v1";

const languageSelect = document.getElementById("languageSelect");
const language = getSavedLanguage("en");
if ([...languageSelect.options].some((option) => option.value === language)) {
  languageSelect.value = language;
}
loadLanguage(languageSelect.value, { version: "navigation-v1" });
languageSelect.addEventListener("change", () => loadLanguage(languageSelect.value, { version: "navigation-v1" }));
