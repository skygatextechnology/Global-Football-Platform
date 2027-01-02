import { getSupabaseClient, isSupabaseConfigured } from "./supabase-client.js";

const forms = document.getElementById("authForms");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const passwordResetForm = document.getElementById("passwordResetForm");
const signedInPanel = document.getElementById("signedInPanel");
const statusElement = document.getElementById("accountStatus");
const tabs = [...document.querySelectorAll("[data-auth-mode]")];
const returnToSgx = new URLSearchParams(window.location.search).get("next") === "sgx";

function getAuthRedirectUrl() {
  const url = new URL("./account.html", window.location.href);
  if (returnToSgx) {
    url.searchParams.set("mode", "login");
    url.searchParams.set("next", "sgx");
  }
  return url.href;
}

function showStatus(message, state = "") {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

function showMode(mode) {
  const isLogin = mode === "login";
  document.querySelectorAll("[data-password-targets]").forEach(toggle => {
    toggle.checked = false;
    for (const id of toggle.dataset.passwordTargets.split(",")) {
      document.getElementById(id).type = "password";
    }
  });
  forms.hidden = false;
  signedInPanel.hidden = true;
  passwordResetForm.hidden = true;
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  document.getElementById("accountTitle").textContent = isLogin ? "Welcome back" : "Create your account";
  document.getElementById("accountDescription").textContent = isLogin
    ? "Sign in with your username and password to continue."
    : "Create an account to personalize your football experience.";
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
  passwordResetForm.hidden = true;
  if (isSignedIn) {
    document.getElementById("accountEmail").textContent = user.email || "Account";
    showStatus("You are signed in.", "success");
    if (returnToSgx && (user.email_confirmed_at || user.confirmed_at)) {
      window.location.replace(new URL("./SGX%20FOOTBALL%20AI/index.html", window.location.href).href);
    }
  }
}

function showPasswordReset() {
  forms.hidden = true;
  signedInPanel.hidden = true;
  passwordResetForm.hidden = false;
  showStatus("Choose a new password for your account.");
}

async function getClientOrReportError() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase Auth is not configured for this site.");
  }
  const client = await getSupabaseClient();
  if (!client) throw new Error("Unable to initialize the Supabase client.");
  return client;
}

async function invokeUsernameAuth(client, body) {
  const { data, error } = await client.functions.invoke("login-with-username", { body });
  if (error) {
    let message = error.message || "Username authentication failed.";
    if (error.context && typeof error.context.json === "function") {
      const details = await error.context.json().catch(() => ({}));
      message = details.error || message;
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

async function handleLogin(event) {
  event.preventDefault();
  const submitButton = loginForm.querySelector('[type="submit"]');
  submitButton.disabled = true;
  showStatus("Signing in...");

  try {
    const client = await getClientOrReportError();
    const username = document.getElementById("loginUsername").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value;
    const session = await invokeUsernameAuth(client, {
      action: "login",
      username,
      password
    });
    if (!session?.access_token || !session?.refresh_token) {
      throw new Error("Username sign-in did not return a valid session.");
    }
    const { error } = await client.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token
    });
    if (error) throw error;
    showStatus("Signed in successfully.", "success");
    if (!returnToSgx) {
      window.location.replace(new URL("./matches.html", window.location.href).href);
    }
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
    const username = document.getElementById("registerUsername").value.trim().toLowerCase();
    const { data, error } = await client.auth.signUp({
      email: document.getElementById("registerEmail").value.trim(),
      password,
      options: {
        data: {
          username,
          display_name: username,
          country: document.getElementById("registerCountry").value.trim()
        },
        emailRedirectTo: getAuthRedirectUrl()
      }
    });
    if (error) throw error;
    if (data.session) {
      renderSession(data.session.user);
      showStatus("Your account is ready and you are signed in.", "success");
    } else {
      document.getElementById("loginUsername").value = username;
      showMode("login");
      showStatus("Account created. Check your email to confirm your address, then sign in.", "success");
    }
  } catch (error) {
    showStatus(error.message || "Account registration failed.", "error");
  } finally {
    submitButton.disabled = false;
  }
}

async function handleForgotPassword() {
  const username = document.getElementById("loginUsername").value.trim().toLowerCase();
  if (!username) {
    showStatus("Enter your username first.", "error");
    return;
  }

  const button = document.getElementById("forgotPasswordButton");
  button.disabled = true;
  showStatus("Requesting password reset...");
  try {
    const client = await getClientOrReportError();
    const redirectTo = getAuthRedirectUrl();
    await invokeUsernameAuth(client, {
      action: "reset_password",
      username,
      redirectTo
    });
    showStatus("If an account matches, password reset instructions will be emailed.", "success");
  } catch (error) {
    showStatus(error.message || "Unable to request a password reset.", "error");
  } finally {
    button.disabled = false;
  }
}

async function handlePasswordReset(event) {
  event.preventDefault();
  const password = document.getElementById("newPassword").value;
  const passwordConfirm = document.getElementById("newPasswordConfirm").value;
  if (password !== passwordConfirm) {
    showStatus("The passwords do not match.", "error");
    return;
  }

  const button = passwordResetForm.querySelector('[type="submit"]');
  button.disabled = true;
  showStatus("Updating your password...");
  try {
    const client = await getClientOrReportError();
    const { data, error } = await client.auth.updateUser({ password });
    if (error) throw error;
    renderSession(data.user);
    showStatus("Password updated successfully.", "success");
  } catch (error) {
    showStatus(error.message || "Unable to update your password.", "error");
  } finally {
    button.disabled = false;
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
showMode(new URLSearchParams(window.location.search).get("mode") === "register" ? "register" : "login");
loginForm.addEventListener("submit", handleLogin);
registerForm.addEventListener("submit", handleRegistration);
passwordResetForm.addEventListener("submit", handlePasswordReset);
document.getElementById("signOutButton").addEventListener("click", handleSignOut);
document.getElementById("forgotPasswordButton").addEventListener("click", handleForgotPassword);
document.querySelectorAll("[data-password-targets]").forEach(toggle => {
  toggle.addEventListener("change", () => {
    for (const id of toggle.dataset.passwordTargets.split(",")) {
      document.getElementById(id).type = toggle.checked ? "text" : "password";
    }
  });
});

async function initializeAccount() {
  if (!isSupabaseConfigured()) {
    showStatus("Supabase Auth is not configured for this site.", "error");
    return;
  }

  try {
    const client = await getClientOrReportError();
    let passwordRecovery = false;
    client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        passwordRecovery = true;
        showPasswordReset();
        return;
      }
      renderSession(session?.user || null);
    });
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!passwordRecovery) renderSession(data.session?.user || null);
  } catch (error) {
    showStatus(error.message || "Unable to load your account.", "error");
  }
}

initializeAccount();
