import { getSavedLanguage, loadLanguage } from "./translation-service.js?v=welcome-v1";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase-client.js";

const languageSelect = document.getElementById("languageSelect");
const accountLink = document.getElementById("headerAccountLink");
const signOutButton = document.getElementById("headerSignOutButton");
const authStatus = document.getElementById("headerAuthStatus");
const language = getSavedLanguage("en");
if ([...languageSelect.options].some((option) => option.value === language)) {
  languageSelect.value = language;
}
loadLanguage(languageSelect.value, { version: "my-teams-v1" });
languageSelect.addEventListener("change", () => loadLanguage(languageSelect.value, { version: "my-teams-v1" }));

function renderHeaderSession(user) {
  const metadata = user?.user_metadata || {};
  const name = [metadata.username, metadata.display_name]
    .find((value) => typeof value === "string" && value.trim())?.trim()
    || user?.email?.split("@")[0];

  accountLink.textContent = name ? `Welcome, ${name}` : "Welcome";
  signOutButton.hidden = !user;
  authStatus.hidden = true;
  authStatus.textContent = "";
}

async function initializeHeaderSession() {
  if (!isSupabaseConfigured()) return;

  try {
    const client = await getSupabaseClient();
    if (!client) throw new Error("Unable to initialize the Supabase client.");

    client.auth.onAuthStateChange((_event, session) => {
      renderHeaderSession(session?.user || null);
    });
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    renderHeaderSession(data.session?.user || null);
  } catch (error) {
    console.error("Unable to load the header account session:", error);
  }
}

signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  try {
    const client = await getSupabaseClient();
    if (!client) throw new Error("Unable to initialize the Supabase client.");
    const { error } = await client.auth.signOut();
    if (error) throw error;
  } catch (error) {
    console.error("Unable to sign out from the header:", error);
    authStatus.textContent = "Sign out failed. Please try again.";
    authStatus.hidden = false;
    signOutButton.disabled = false;
  }
});

initializeHeaderSession();
