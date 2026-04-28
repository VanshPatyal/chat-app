/**
 * Local Chat Server — Express + WebSocket
 * Features: Email OTP verification, hashed passwords, persistent data, friend system
 */
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const { WebSocketServer } = require("ws");
const crypto = require("crypto");
const { v4: uuidv4 } = require("uuid");
const url = require("url");
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");

const PORT = 8085;
const DATA_DIR = path.join(__dirname, "data");

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ── Persistence helpers ────────────────────────────────────────────────────
function loadJSON(filename, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), "utf-8")); }
  catch { return fallback; }
}
function saveJSON(filename, data) {
  fs.writeFileSync(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2));
}

// ── Load persisted data ────────────────────────────────────────────────────
let users = loadJSON("users.json", {});

const friendships = new Map();
for (const [k, v] of Object.entries(loadJSON("friendships.json", {})))
  friendships.set(k, new Set(v));

const pendingRequests = new Map();
for (const [k, v] of Object.entries(loadJSON("requests.json", {})))
  pendingRequests.set(k, v);

const messageStore = new Map();
for (const [k, v] of Object.entries(loadJSON("messages.json", {})))
  messageStore.set(k, v);

// ── Runtime-only stores ────────────────────────────────────────────────────
const sessions = new Map();    // token -> userId
const connections = new Map(); // userId -> WebSocket
const otpStore = new Map();    // email -> { otp, expires, userData }

// ── Email transporter (Gmail SMTP) ─────────────────────────────────────────
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

async function sendOTPEmail(email, otp) {
  const mailOptions = {
    from: `"ChatApp" <${process.env.SMTP_USER}>`,
    to: email,
    subject: "ChatApp - Email Verification Code",
    html: `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:30px;background:#1f2c34;border-radius:12px;color:#e9edef">
        <h2 style="color:#00a884;margin-bottom:8px">💬 ChatApp</h2>
        <p style="color:#8696a0;font-size:14px">Verify your email to complete registration</p>
        <div style="background:#111b21;border-radius:8px;padding:24px;margin:20px 0;text-align:center">
          <p style="color:#8696a0;font-size:13px;margin:0 0 10px">Your verification code:</p>
          <h1 style="color:#00a884;font-size:36px;letter-spacing:8px;margin:0">${otp}</h1>
        </div>
        <p style="color:#8696a0;font-size:12px">This code expires in <strong>5 minutes</strong>. Do not share it with anyone.</p>
      </div>
    `,
  };
  await transporter.sendMail(mailOptions);
}

// ── Password hashing (Node built-in crypto.scrypt) ────────────────────────
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  return crypto.scryptSync(password, salt, 64).toString("hex") === hash;
}

// ── Persist helpers ────────────────────────────────────────────────────────
function persistUsers() { saveJSON("users.json", users); }
function persistFriendships() {
  const o = {}; for (const [k, v] of friendships) o[k] = [...v];
  saveJSON("friendships.json", o);
}
function persistRequests() {
  const o = {}; for (const [k, v] of pendingRequests) o[k] = v;
  saveJSON("requests.json", o);
}
function persistMessages() {
  const o = {}; for (const [k, v] of messageStore) o[k] = v;
  saveJSON("messages.json", o);
}

// ═══════════════════════════════════════════════════════════════════════════
// EXPRESS AUTH API
// ═══════════════════════════════════════════════════════════════════════════
const app = express();
app.use(cors());
app.use(express.json({ limit: "50mb" }));

// ── Direct Register (no OTP) ───────────────────────────────────────────────
app.post("/api/register", (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password)
    return res.status(400).json({ error: "All fields are required" });
  if (username.trim().length < 2)
    return res.status(400).json({ error: "Username must be at least 2 characters" });
  if (!/\S+@\S+\.\S+/.test(email))
    return res.status(400).json({ error: "Please enter a valid email address" });
  if (password.length < 4)
    return res.status(400).json({ error: "Password must be at least 4 characters" });

  const uid = username.trim().toLowerCase();
  const emailLower = email.toLowerCase();

  if (users[uid])
    return res.status(409).json({ error: "Username already exists! Try a different name." });

  const emailTaken = Object.values(users).some(u => u.email === emailLower);
  if (emailTaken)
    return res.status(409).json({ error: "This email is already registered. Try logging in." });

  users[uid] = {
    username: uid,
    displayName: username.trim(),
    email: emailLower,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  persistUsers();

  const token = uuidv4();
  sessions.set(token, uid);
  console.log(`📝 Registered: ${uid}`);

  res.json({ token, userId: uid, displayName: username.trim() });
});

// ── Step 1: Send OTP ───────────────────────────────────────────────────────
app.post("/api/send-otp", async (req, res) => {
  const { username, email, password } = req.body;
  if (!username || !email || !password)
    return res.status(400).json({ error: "All fields are required" });
  if (username.trim().length < 2)
    return res.status(400).json({ error: "Username must be at least 2 characters" });
  if (!/\S+@\S+\.\S+/.test(email))
    return res.status(400).json({ error: "Please enter a valid email address" });
  if (password.length < 4)
    return res.status(400).json({ error: "Password must be at least 4 characters" });

  const uid = username.trim().toLowerCase();

  if (users[uid])
    return res.status(409).json({ error: "Username already exists! Try a different name." });

  const emailLower = email.toLowerCase();
  const emailTaken = Object.values(users).some(u => u.email === emailLower);
  if (emailTaken)
    return res.status(409).json({ error: "This email is already registered. Try logging in." });

  // Check SMTP config
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS || process.env.SMTP_PASS === "your-app-password-here") {
    return res.status(500).json({ error: "Email service not configured. Please set SMTP_PASS in backend/.env" });
  }

  const otp = generateOTP();
  const expires = Date.now() + 5 * 60 * 1000; // 5 minutes

  try {
    await sendOTPEmail(emailLower, otp);
    otpStore.set(emailLower, {
      otp,
      expires,
      userData: { uid, displayName: username.trim(), email: emailLower, password },
    });
    console.log(`📧 OTP sent to ${emailLower} for user ${uid}`);
    res.json({ message: "OTP sent successfully", email: emailLower });
  } catch (err) {
    console.error("❌ Failed to send OTP:", err.message);
    res.status(500).json({ error: "Failed to send OTP email. Check your SMTP settings in backend/.env" });
  }
});

// ── Step 2: Verify OTP & Create Account ────────────────────────────────────
app.post("/api/verify-otp", (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp)
    return res.status(400).json({ error: "Email and OTP are required" });

  const emailLower = email.toLowerCase();
  const stored = otpStore.get(emailLower);

  if (!stored)
    return res.status(400).json({ error: "No OTP found for this email. Please request a new one." });

  if (Date.now() > stored.expires) {
    otpStore.delete(emailLower);
    return res.status(400).json({ error: "OTP has expired. Please request a new one." });
  }

  if (stored.otp !== otp.trim())
    return res.status(400).json({ error: "Invalid OTP. Please check and try again." });

  // OTP valid — create the account
  const { uid, displayName, password } = stored.userData;
  otpStore.delete(emailLower);

  // Double-check uniqueness (could have changed during OTP wait)
  if (users[uid])
    return res.status(409).json({ error: "Username was taken while verifying. Try a different name." });

  users[uid] = {
    username: uid,
    displayName,
    email: emailLower,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  persistUsers();

  const token = uuidv4();
  sessions.set(token, uid);
  console.log(`📝 Registered (verified): ${uid}`);

  res.json({ token, userId: uid, displayName });
});

// ── Login ──────────────────────────────────────────────────────────────────
app.post("/api/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: "Username and password are required" });

  const uid = username.trim().toLowerCase();
  const user = users[uid];

  if (!user || !verifyPassword(password, user.passwordHash))
    return res.status(401).json({ error: "Invalid username or password" });

  if (connections.has(uid))
    return res.status(409).json({ error: "This account is already logged in elsewhere" });

  const token = uuidv4();
  sessions.set(token, uid);
  console.log(`🔑 Login: ${uid}`);

  res.json({ token, userId: uid, displayName: user.displayName });
});

// ── Verify token ───────────────────────────────────────────────────────────
app.post("/api/verify", (req, res) => {
  const { token } = req.body;
  const uid = sessions.get(token);
  if (!uid || !users[uid])
    return res.status(401).json({ error: "Session expired" });
  res.json({ userId: uid, displayName: users[uid].displayName });
});

// ── Logout ─────────────────────────────────────────────────────────────────
app.post("/api/logout", (req, res) => {
  const { token } = req.body;
  sessions.delete(token);
  res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════════════════
// WEBSOCKET SERVER (attached to HTTP)
// ═══════════════════════════════════════════════════════════════════════════
const server = http.createServer(app);
const wss = new WebSocketServer({ server, maxPayload: 50 * 1024 * 1024 });

wss.on("connection", (ws, req) => {
  const query = url.parse(req.url, true).query;
  const token = query.token;

  if (!token) { ws.close(4000, "Missing token"); return; }

  const userId = sessions.get(token);
  if (!userId) {
    safeSend(ws, { type: "auth_error", message: "Session expired. Please login again." });
    ws.close(4002, "Invalid token");
    return;
  }

  if (connections.has(userId)) {
    safeSend(ws, { type: "auth_error", message: "Already logged in elsewhere" });
    ws.close(4003, "Already connected");
    return;
  }

  connections.set(userId, ws);
  ws.userId = userId;

  if (!friendships.has(userId)) friendships.set(userId, new Set());
  if (!pendingRequests.has(userId)) pendingRequests.set(userId, []);

  console.log(`✅ Connected: ${userId} (${connections.size} total)`);

  safeSend(ws, { type: "authenticated", userId });
  sendFriendsList(userId);
  sendPendingRequests(userId);
  sendChatHistory(userId);

  // Notify friends
  for (const fid of friendships.get(userId)) {
    const fws = connections.get(fid);
    if (fws) safeSend(fws, { type: "status_update", userId, status: "online" });
  }

  ws.on("message", (raw) => {
    let body;
    try { body = JSON.parse(raw.toString()); } catch { return; }
    switch (body.action) {
      case "sendMessage":          handleSendMessage(ws, userId, body); break;
      case "searchUser":           handleSearchUser(ws, userId, body); break;
      case "sendFriendRequest":    handleSendFriendRequest(ws, userId, body); break;
      case "respondFriendRequest": handleRespondFriendRequest(ws, userId, body); break;
      default: break;
    }
  });

  ws.on("close", () => {
    if (connections.get(userId) !== ws) return;
    connections.delete(userId);
    console.log(`👋 Disconnected: ${userId} (${connections.size} remaining)`);
    for (const fid of (friendships.get(userId) || [])) {
      const fws = connections.get(fid);
      if (fws) safeSend(fws, { type: "status_update", userId, status: "offline" });
    }
  });

  ws.on("error", (err) => console.error(`❌ ${userId}:`, err.message));
});

// ═══════════════════════════════════════════════════════════════════════════
// SERVE FRONTEND (production build)
// ═══════════════════════════════════════════════════════════════════════════
const frontendBuild = path.join(__dirname, "..", "frontend", "build");
if (fs.existsSync(frontendBuild)) {
  app.use(express.static(frontendBuild));
  app.get("*", (req, res) => {
    if (!req.path.startsWith("/api")) {
      res.sendFile(path.join(frontendBuild, "index.html"));
    }
  });
  console.log("📦 Serving frontend from:", frontendBuild);
}

server.listen(PORT, "0.0.0.0", () => {
  console.log(`\n✅ Server running on http://0.0.0.0:${PORT}`);
  console.log(`   WebSocket: ws://0.0.0.0:${PORT}`);
  console.log(`   Users registered: ${Object.keys(users).length}`);
  console.log(`   Stored conversations: ${messageStore.size}\n`);
});

// ═══════════════════════════════════════════════════════════════════════════
// ACTION HANDLERS
// ═══════════════════════════════════════════════════════════════════════════

function handleSendMessage(senderWs, fromUserId, body) {
  const { toUserId, message, file } = body;
  if (!toUserId || (!message && !file)) return;

  const messageId = uuidv4();
  const timestamp = new Date().toISOString();
  const conversationId = [fromUserId, toUserId].sort().join("#");

  const chatMessage = { messageId, fromUserId, toUserId, message: message || "", conversationId, timestamp };
  if (file) chatMessage.file = file;

  // Store in memory (full data)
  if (!messageStore.has(conversationId)) messageStore.set(conversationId, []);
  messageStore.get(conversationId).push(chatMessage);

  // Persist to disk (strip file.data to keep JSON small)
  persistMessageToDisk(conversationId, chatMessage);

  const recipientWs = connections.get(toUserId);
  if (recipientWs) safeSend(recipientWs, { type: "message", ...chatMessage });
  safeSend(senderWs, { type: "message_sent", ...chatMessage });

  const logMsg = file ? `📎 ${file.name}` : `"${message}"`;
  console.log(`📤 ${fromUserId} → ${toUserId}: ${logMsg}`);
}

function persistMessageToDisk(conversationId, chatMessage) {
  const allMsgs = loadJSON("messages.json", {});
  if (!allMsgs[conversationId]) allMsgs[conversationId] = [];

  // Strip file.data for disk (too large)
  const toSave = { ...chatMessage };
  if (toSave.file && toSave.file.data) {
    toSave.file = { name: toSave.file.name, type: toSave.file.type, size: toSave.file.size };
  }
  allMsgs[conversationId].push(toSave);
  saveJSON("messages.json", allMsgs);
}

function handleSearchUser(ws, userId, body) {
  const q = (body.query || "").trim().toLowerCase();
  if (!q) { safeSend(ws, { type: "search_result", users: [] }); return; }

  const results = [];
  for (const [uid, user] of Object.entries(users)) {
    if (uid === userId) continue;
    if (!uid.includes(q) && !user.displayName.toLowerCase().includes(q)) continue;

    results.push({
      userId: uid,
      displayName: user.displayName,
      status: connections.has(uid) ? "online" : "offline",
      isFriend: friendships.get(userId)?.has(uid) || false,
      requestSent: (pendingRequests.get(uid) || []).some(r => r.from === userId),
      requestReceived: (pendingRequests.get(userId) || []).some(r => r.from === uid),
    });
  }
  safeSend(ws, { type: "search_result", users: results });
}

function handleSendFriendRequest(ws, fromUserId, body) {
  const { toUserId } = body;
  if (!toUserId || !users[toUserId]) {
    safeSend(ws, { type: "friend_request_error", message: "User not found" }); return;
  }
  if (fromUserId === toUserId) {
    safeSend(ws, { type: "friend_request_error", message: "Cannot add yourself" }); return;
  }
  if (friendships.get(fromUserId)?.has(toUserId)) {
    safeSend(ws, { type: "friend_request_error", message: "Already friends" }); return;
  }

  // Mutual request → auto-accept
  const myPending = pendingRequests.get(fromUserId) || [];
  const mutualIdx = myPending.findIndex(r => r.from === toUserId);
  if (mutualIdx !== -1) {
    myPending.splice(mutualIdx, 1);
    persistRequests();
    addFriendship(fromUserId, toUserId);
    return;
  }

  const theirPending = pendingRequests.get(toUserId) || [];
  if (theirPending.some(r => r.from === fromUserId)) {
    safeSend(ws, { type: "friend_request_error", message: "Request already sent" }); return;
  }

  const req = { id: uuidv4(), from: fromUserId, timestamp: new Date().toISOString() };
  if (!pendingRequests.has(toUserId)) pendingRequests.set(toUserId, []);
  pendingRequests.get(toUserId).push(req);
  persistRequests();

  safeSend(ws, { type: "friend_request_sent", toUserId });
  console.log(`📨 Friend request: ${fromUserId} → ${toUserId}`);

  const recipientWs = connections.get(toUserId);
  if (recipientWs) sendPendingRequests(toUserId);
}

function handleRespondFriendRequest(ws, userId, body) {
  const { fromUserId, accept } = body;
  const reqs = pendingRequests.get(userId) || [];
  const idx = reqs.findIndex(r => r.from === fromUserId);
  if (idx === -1) return;

  reqs.splice(idx, 1);
  persistRequests();

  if (accept) {
    addFriendship(userId, fromUserId);
  } else {
    safeSend(ws, { type: "friend_request_declined", fromUserId });
    const fromWs = connections.get(fromUserId);
    if (fromWs) safeSend(fromWs, { type: "friend_request_rejected", byUserId: userId });
  }

  sendPendingRequests(userId);
}

function addFriendship(userA, userB) {
  if (!friendships.has(userA)) friendships.set(userA, new Set());
  if (!friendships.has(userB)) friendships.set(userB, new Set());
  friendships.get(userA).add(userB);
  friendships.get(userB).add(userA);
  persistFriendships();

  console.log(`🤝 Friends: ${userA} ↔ ${userB}`);

  sendFriendsList(userA);
  sendFriendsList(userB);

  const wsA = connections.get(userA);
  const wsB = connections.get(userB);
  if (wsA) safeSend(wsA, { type: "friend_added", userId: userB });
  if (wsB) safeSend(wsB, { type: "friend_added", userId: userA });
}

// ═══════════════════════════════════════════════════════════════════════════
// DATA SENDERS
// ═══════════════════════════════════════════════════════════════════════════

function sendFriendsList(userId) {
  const ws = connections.get(userId);
  if (!ws) return;
  const friends = friendships.get(userId) || new Set();
  const list = [];
  for (const fid of friends) {
    list.push({ userId: fid, status: connections.has(fid) ? "online" : "offline" });
  }
  safeSend(ws, { type: "friends_list", friends: list });
}

function sendPendingRequests(userId) {
  const ws = connections.get(userId);
  if (!ws) return;
  const reqs = pendingRequests.get(userId) || [];
  safeSend(ws, {
    type: "friend_requests",
    requests: reqs.map(r => ({
      id: r.id, from: r.from, timestamp: r.timestamp,
      status: connections.has(r.from) ? "online" : "offline",
    })),
  });
}

function sendChatHistory(userId) {
  const ws = connections.get(userId);
  if (!ws) return;

  const history = {};
  for (const [convId, msgs] of messageStore) {
    if (convId.includes(userId) && msgs.length > 0) {
      history[convId] = msgs;
    }
  }

  if (Object.keys(history).length > 0) {
    safeSend(ws, { type: "chat_history", conversations: history });
  }
}

function safeSend(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}
