import { getSupabaseClient, isSupabaseConfigured } from "./supabase-client.js";

const forms = document.getElementById("authForms");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const signedInPanel = document.getElementById("signedInPanel");
const statusElement = document.getElementById("accountStatus");
const tabs = [...document.querySelectorAll("[data-auth-mode]")];

function showStatus(message, state = "") {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

function showMode(mode) {
  const isLogin = mode === "login";
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  for (const tab of tabs) {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle("btn-primary", active);
    tab.setAttribute("aria-pressed", String(active));
  }
  showStatus("");
}

function renderSession(user) {
  const isSignedIn = Boolean(user);
  forms.hidden = isSignedIn;
  signedInPanel.hidden = !isSignedIn;
  if (isSignedIn) {
    document.getElementById("accountEmail").textContent = user.email || "Account";
    showStatus("You are signed in.", "success");
  }
}

async function getClientOrReportError() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase Auth is not configured for this site.");
  }
  const client = await getSupabaseClient();
  if (!client) throw new Error("Unable to initialize the Supabase client.");
  return client;
}

async function handleLogin(event) {
  event.preventDefault();
  const submitButton = loginForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  showStatus("Signing in...");

  try {
    const client = await getClientOrReportError();
    const { error } = await client.auth.signInWithPassword({
      email: document.getElementById("loginEmail").value.trim(),
      password: document.getElementById("loginPassword").value
    });
    if (error) throw error;
    showStatus("Signed in successfully.", "success");
  } catch (error) {
    showStatus(error.message || "Sign-in failed.", "error");
  } finally {
    submitButton.disabled = false;
  }
}

async function handleRegistration(event) {
  event.preventDefault();
  const submitButton = registerForm.querySelector('[type="submit"]');
  const password = document.getElementById("registerPassword").value;
  const passwordConfirm = document.getElementById("registerPasswordConfirm").value;
  if (password !== passwordConfirm) {
    showStatus("The passwords do not match.", "error");
    return;
  }

  submitButton.disabled = true;
  showStatus("Creating your account...");

  try {
    const client = await getClientOrReportError();
    const { data, error } = await client.auth.signUp({
      email: document.getElementById("registerEmail").value.trim(),
      password,
      options: {
        data: { display_name: document.getElementById("registerName").value.trim() },
        emailRedirectTo: new URL("./account.html", window.location.href).href
      }
    });
    if (error) throw error;
    if (data.session) {
      renderSession(data.session.user);
      showStatus("Your account is ready and you are signed in.", "success");
    } else {
      showMode("login");
      showStatus("Account created. Check your email to confirm your address, then sign in.", "success");
    }
  } catch (error) {
    showStatus(error.message || "Account registration failed.", "error");
  } finally {
    submitButton.disabled = false;
  }
}

async function handleSignOut() {
  const button = document.getElementById("signOutButton");
  button.disabled = true;
  try {
    const client = await getClientOrReportError();
    const { error } = await client.auth.signOut();
    if (error) throw error;
    renderSession(null);
    showMode("login");
    showStatus("You have signed out.", "success");
  } catch (error) {
    showStatus(error.message || "Sign-out failed.", "error");
  } finally {
    button.disabled = false;
  }
}

for (const tab of tabs) {
  tab.addEventListener("click", () => showMode(tab.dataset.authMode));
}
loginForm.addEventListener("submit", handleLogin);
registerForm.addEventListener("submit", handleRegistration);
document.getElementById("signOutButton").addEventListener("click", handleSignOut);

async function initializeAccount() {
  if (!isSupabaseConfigured()) {
    showStatus("Supabase Auth is not configured for this site.", "error");
    return;
  }

  try {
    const client = await getClientOrReportError();
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    renderSession(data.session?.user || null);
    client.auth.onAuthStateChange((_event, session) => renderSession(session?.user || null));
  } catch (error) {
    showStatus(error.message || "Unable to load your account.", "error");
  }
}

initializeAccount();
