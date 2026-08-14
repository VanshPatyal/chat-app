 /**
 * auth.js — Frontend authentication service
 * Handles registration (with email validation), login, verify, and token storage.
 */

// Use relative URLs so the app works when served by the same Express backend.
// This also avoids “Failed to fetch” caused by wrong env/config.
const API_BASE = process.env.REACT_APP_API_URL || "";

/** Register a new account */
export async function registerUser(username, email, password) {
  const res = await fetch(`${API_BASE}/api/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Registration failed");
  saveSession(data.token, data.userId);
  return data;
}

/** Login with username + password */
export async function loginUser(username, password) {
  const res = await fetch(`${API_BASE}/api/login`, {

    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed");
  saveSession(data.token, data.userId);
  return data;
}

/** Verify existing session token */
export async function verifyToken() {
  const token = getToken();
  if (!token) return null;

  try {
    const res = await fetch(`${API_BASE}/api/verify`, {

      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await res.json();
    if (!res.ok) { clearSession(); return null; }
    return { ...data, token };
  } catch {
    return null;
  }
}

export function saveSession(token, userId) {
  localStorage.setItem("chat_token", token);
  localStorage.setItem("chat_userId", userId);
}

export function getToken() {
  return localStorage.getItem("chat_token");
}

export function clearSession() {
  localStorage.removeItem("chat_token");
  localStorage.removeItem("chat_userId");
}
