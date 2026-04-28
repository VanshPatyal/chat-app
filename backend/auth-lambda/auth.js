/**
 * Auth REST API Lambda handler
 * Handles: /api/register, /api/send-otp, /api/verify-otp, /api/login, /api/verify, /api/logout
 *
 *
 * Environment variables:
 *   USERS_TABLE   - DynamoDB table for user accounts
 *   SESSIONS_TABLE - DynamoDB table for auth sessions
 *   OTP_TABLE      - DynamoDB table for OTP codes
 *   SMTP_USER      - Gmail address for sending OTP emails
 *   SMTP_PASS      - Gmail App Password
 *   AWS_REGION     - AWS region
 */

const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  DeleteCommand,
  QueryCommand,
  ScanCommand,
} = require("@aws-sdk/lib-dynamodb");
const crypto = require("crypto");
const { v4: uuidv4 } = require("uuid");
const nodemailer = require("nodemailer");

// ── DynamoDB setup ──────────────────────────────────────────────────────────
const client = new DynamoDBClient({ region: process.env.AWS_REGION || "eu-north-1" });
const db = DynamoDBDocumentClient.from(client);

const USERS_TABLE    = process.env.USERS_TABLE || "ChatAppUsers";
const SESSIONS_TABLE = process.env.SESSIONS_TABLE || "ChatAppSessions";
const OTP_TABLE      = process.env.OTP_TABLE || "ChatAppOTP";

// ── Email transporter ───────────────────────────────────────────────────────
let transporter;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

// ── CORS headers (allow S3-hosted frontend) ─────────────────────────────────
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(statusCode, body) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

// ── Password hashing ────────────────────────────────────────────────────────
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  return crypto.scryptSync(password, salt, 64).toString("hex") === hash;
}

// ── OTP helpers ─────────────────────────────────────────────────────────────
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
  await getTransporter().sendMail(mailOptions);
}

// ── DynamoDB helpers for users ──────────────────────────────────────────────

async function getUser(userId) {
  const result = await db.send(new GetCommand({
    TableName: USERS_TABLE,
    Key: { userId },
  }));
  return result.Item || null;
}

async function findUserByEmail(email) {
  // Use a scan with filter — fine for small user bases
  // For production, create a GSI on email
  const result = await db.send(new ScanCommand({
    TableName: USERS_TABLE,
    FilterExpression: "email = :email",
    ExpressionAttributeValues: { ":email": email },
    Limit: 1,
  }));
  return result.Items?.[0] || null;
}

async function saveUser(user) {
  await db.send(new PutCommand({
    TableName: USERS_TABLE,
    Item: user,
  }));
}

// ── DynamoDB helpers for sessions ───────────────────────────────────────────

async function getSession(token) {
  const result = await db.send(new GetCommand({
    TableName: SESSIONS_TABLE,
    Key: { token },
  }));
  return result.Item || null;
}

async function saveSession(token, userId) {
  await db.send(new PutCommand({
    TableName: SESSIONS_TABLE,
    Item: {
      token,
      userId,
      createdAt: new Date().toISOString(),
      ttl: Math.floor(Date.now() / 1000) + 86400 * 7, // 7 days
    },
  }));
}

async function deleteSession(token) {
  await db.send(new DeleteCommand({
    TableName: SESSIONS_TABLE,
    Key: { token },
  }));
}

// ── DynamoDB helpers for OTP ────────────────────────────────────────────────

async function saveOTP(email, otpData) {
  await db.send(new PutCommand({
    TableName: OTP_TABLE,
    Item: {
      email,
      ...otpData,
      ttl: Math.floor(Date.now() / 1000) + 600, // 10 min TTL for cleanup
    },
  }));
}

async function getOTP(email) {
  const result = await db.send(new GetCommand({
    TableName: OTP_TABLE,
    Key: { email },
  }));
  return result.Item || null;
}

async function deleteOTP(email) {
  await db.send(new DeleteCommand({
    TableName: OTP_TABLE,
    Key: { email },
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
// ROUTE HANDLERS
// ═══════════════════════════════════════════════════════════════════════════

async function handleRegister(body) {
  const { username, email, password } = body;

  if (!username || !email || !password)
    return respond(400, { error: "All fields are required" });
  if (username.trim().length < 2)
    return respond(400, { error: "Username must be at least 2 characters" });
  if (!/\S+@\S+\.\S+/.test(email))
    return respond(400, { error: "Please enter a valid email address" });
  if (password.length < 4)
    return respond(400, { error: "Password must be at least 4 characters" });

  const uid = username.trim().toLowerCase();
  const emailLower = email.toLowerCase();

  // Check if username exists
  const existingUser = await getUser(uid);
  if (existingUser)
    return respond(409, { error: "Username already exists! Try a different name." });

  // Check if email already registered
  const emailUser = await findUserByEmail(emailLower);
  if (emailUser)
    return respond(409, { error: "This email is already registered. Try logging in." });

  // Save user to DynamoDB
  await saveUser({
    userId: uid,
    username: uid,
    displayName: username.trim(),
    email: emailLower,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  });

  // Create session
  const token = uuidv4();
  await saveSession(token, uid);
  console.log(`📝 Registered: ${uid}`);

  return respond(200, { token, userId: uid, displayName: username.trim() });
}

async function handleSendOTP(body) {
  const { username, email, password } = body;

  if (!username || !email || !password)
    return respond(400, { error: "All fields are required" });
  if (username.trim().length < 2)
    return respond(400, { error: "Username must be at least 2 characters" });
  if (!/\S+@\S+\.\S+/.test(email))
    return respond(400, { error: "Please enter a valid email address" });
  if (password.length < 4)
    return respond(400, { error: "Password must be at least 4 characters" });

  const uid = username.trim().toLowerCase();
  const emailLower = email.toLowerCase();

  // Check if username exists
  const existingUser = await getUser(uid);
  if (existingUser)
    return respond(409, { error: "Username already exists! Try a different name." });

  // Check if email already registered
  const emailUser = await findUserByEmail(emailLower);
  if (emailUser)
    return respond(409, { error: "This email is already registered. Try logging in." });

  // Check SMTP config
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS || process.env.SMTP_PASS === "your-app-password-here") {
    return respond(500, { error: "Email service not configured on server." });
  }

  const otp = generateOTP();
  const expires = Date.now() + 5 * 60 * 1000; // 5 minutes

  try {
    await sendOTPEmail(emailLower, otp);
    await saveOTP(emailLower, {
      otp,
      expires,
      uid,
      displayName: username.trim(),
      emailLower,
      password, // stored temporarily, hashed on verification
    });
    console.log(`📧 OTP sent to ${emailLower} for user ${uid}`);
    return respond(200, { message: "OTP sent successfully", email: emailLower });
  } catch (err) {
    console.error("❌ Failed to send OTP:", err.message);
    return respond(500, { error: "Failed to send OTP email. Check server SMTP settings." });
  }
}

async function handleVerifyOTP(body) {
  const { email, otp } = body;
  if (!email || !otp)
    return respond(400, { error: "Email and OTP are required" });

  const emailLower = email.toLowerCase();
  const stored = await getOTP(emailLower);

  if (!stored)
    return respond(400, { error: "No OTP found for this email. Please request a new one." });

  if (Date.now() > stored.expires) {
    await deleteOTP(emailLower);
    return respond(400, { error: "OTP has expired. Please request a new one." });
  }

  if (stored.otp !== otp.trim())
    return respond(400, { error: "Invalid OTP. Please check and try again." });

  // OTP valid — create the account
  const { uid, displayName, password } = stored;
  await deleteOTP(emailLower);

  // Double-check uniqueness
  const existingUser = await getUser(uid);
  if (existingUser)
    return respond(409, { error: "Username was taken while verifying. Try a different name." });

  // Save user to DynamoDB
  await saveUser({
    userId: uid,
    username: uid,
    displayName,
    email: emailLower,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  });

  // Create session
  const token = uuidv4();
  await saveSession(token, uid);
  console.log(`📝 Registered (verified): ${uid}`);

  return respond(200, { token, userId: uid, displayName });
}

async function handleLogin(body) {
  const { username, password } = body;
  if (!username || !password)
    return respond(400, { error: "Username and password are required" });

  const uid = username.trim().toLowerCase();
  const user = await getUser(uid);

  if (!user || !verifyPassword(password, user.passwordHash))
    return respond(401, { error: "Invalid username or password" });

  const token = uuidv4();
  await saveSession(token, uid);
  console.log(`🔑 Login: ${uid}`);

  return respond(200, { token, userId: uid, displayName: user.displayName });
}

async function handleVerify(body) {
  const { token } = body;
  if (!token)
    return respond(401, { error: "No token provided" });

  const session = await getSession(token);
  if (!session)
    return respond(401, { error: "Session expired" });

  const user = await getUser(session.userId);
  if (!user)
    return respond(401, { error: "Session expired" });

  return respond(200, { userId: session.userId, displayName: user.displayName });
}

async function handleLogout(body) {
  const { token } = body;
  if (token) await deleteSession(token);
  return respond(200, { ok: true });
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN LAMBDA HANDLER
// ═══════════════════════════════════════════════════════════════════════════

exports.handler = async (event) => {
  console.log("Auth event:", JSON.stringify({
    method: event.httpMethod || event.requestContext?.http?.method,
    path: event.path || event.rawPath,
  }));

  // Handle CORS preflight
  const method = event.httpMethod || event.requestContext?.http?.method;
  if (method === "OPTIONS") {
    return respond(200, { ok: true });
  }

  // Parse body
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return respond(400, { error: "Invalid JSON" });
  }

  // Route based on path
  const path = event.path || event.rawPath || "";

  if (path.endsWith("/api/register")) {
    return handleRegister(body);
  }
  if (path.endsWith("/api/send-otp")) {
    return handleSendOTP(body);
  }
  if (path.endsWith("/api/verify-otp")) {
    return handleVerifyOTP(body);
  }
  if (path.endsWith("/api/login")) {
    return handleLogin(body);
  }
  if (path.endsWith("/api/verify")) {
    return handleVerify(body);
  }
  if (path.endsWith("/api/logout")) {
    return handleLogout(body);
  }

  return respond(404, { error: "Not found" });
};
