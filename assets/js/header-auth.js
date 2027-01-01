import { getSupabaseClient, isSupabaseConfigured } from "./supabase-client.js";

function renderHeaderSession(user, accountLink, signOutButton, authStatus) {
  const metadata = user?.user_metadata || {};
  const name = [metadata.username, metadata.display_name]
    .find((value) => typeof value === "string" && value.trim())?.trim()
    || user?.email?.split("@")[0];

  accountLink.textContent = user ? (name ? `Welcome, ${name}` : "Welcome") : "Account";
  signOutButton.hidden = !user;
  if (authStatus) {
    authStatus.hidden = true;
    authStatus.textContent = "";
  }
}

export async function initializeHeaderAuth() {
  const accountLink = document.getElementById("headerAccountLink");
  const signOutButton = document.getElementById("headerSignOutButton");
  const authStatus = document.getElementById("headerAuthStatus");
  if (!accountLink || !signOutButton || !isSupabaseConfigured()) return;

  signOutButton.addEventListener("click", async () => {
    signOutButton.disabled = true;
    try {
      const client = await getSupabaseClient();
      if (!client) throw new Error("Unable to initialize the Supabase client.");
      const { error } = await client.auth.signOut();
      if (error) throw error;
    } catch (error) {
      console.error("Unable to sign out from the header:", error);
      if (authStatus) {
        authStatus.textContent = "Sign out failed. Please try again.";
        authStatus.hidden = false;
      }
      signOutButton.disabled = false;
    }
  });

  try {
    const client = await getSupabaseClient();
    if (!client) throw new Error("Unable to initialize the Supabase client.");

    client.auth.onAuthStateChange((_event, session) => {
      renderHeaderSession(session?.user || null, accountLink, signOutButton, authStatus);
    });
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    renderHeaderSession(data.session?.user || null, accountLink, signOutButton, authStatus);
  } catch (error) {
    console.error("Unable to load the header account session:", error);
  }
}
