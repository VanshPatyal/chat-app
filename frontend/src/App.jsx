/**
 * App.jsx
 * Root component — Registration/Login auth, friend system, persistent chat.
 */

import { useState, useCallback, useEffect } from "react";
import { useWebSocket } from "./hooks/useWebSocket";
import { registerUser, loginUser, verifyToken, clearSession } from "./services/auth";
import UserList from "./components/UserList";
import ChatWindow from "./components/ChatWindow";
import AddFriendModal from "./components/AddFriendModal";
import FriendRequests from "./components/FriendRequests";
import "./App.css";

export default function App() {
  // ── Auth state ─────────────────────────────────────────────────────────────
  const [authToken,     setAuthToken]     = useState(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [isLoggedIn,    setIsLoggedIn]    = useState(false);
  const [authLoading,   setAuthLoading]   = useState(true);

  // ── Login/Register form ────────────────────────────────────────────────────
  const [authTab,   setAuthTab]   = useState("login"); // "login" | "register"
  const [formUser,  setFormUser]  = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPass,  setFormPass]  = useState("");
  const [formPass2, setFormPass2] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy,  setAuthBusy]  = useState(false);

  // ── UI state ───────────────────────────────────────────────────────────────
  const [selectedUser, setSelectedUser]          = useState(null);
  const [friends,      setFriends]               = useState([]);
  const [friendRequests, setFriendRequestsList]  = useState([]);
  const [searchResults,  setSearchResults]       = useState([]);
  const [showAddFriend,      setShowAddFriend]      = useState(false);
  const [showFriendRequests, setShowFriendRequests] = useState(false);
  const [toasts, setToasts]                        = useState([]);
  const [conversations, setConversations]          = useState({});

  const addToast = useCallback((message, type = "info") => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3500);
  }, []);

  // ── Auto-login on mount ────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const result = await verifyToken();
        if (result) {
          setAuthToken(result.token);
          setCurrentUserId(result.userId);
          setIsLoggedIn(true);
        }
      } catch { /* no valid session */ }
      setAuthLoading(false);
    })();
  }, []);

  // ── Handle incoming WebSocket messages ─────────────────────────────────────
  const handleMessage = useCallback((data) => {
    switch (data.type) {
      case "authenticated": break;

      case "friends_list":
        setFriends(data.friends || []);
        break;

      case "friend_requests":
        setFriendRequestsList(data.requests || []);
        break;

      // ── Chat history (restored from server) ────────────────────────────────
      case "chat_history":
        setConversations((prev) => {
          const merged = { ...prev };
          for (const [convId, msgs] of Object.entries(data.conversations || {})) {
            const existing = merged[convId] || [];
            const existingIds = new Set(existing.map(m => m.messageId));
            const newMsgs = msgs.filter(m => !existingIds.has(m.messageId));
            merged[convId] = [...existing, ...newMsgs];
          }
          return merged;
        });
        break;

      case "search_result":
        setSearchResults(data.users || []);
        break;

      case "friend_request_sent":
        addToast(`Friend request sent to ${data.toUserId}!`, "success");
        setSearchResults((prev) =>
          prev.map((u) => u.userId === data.toUserId ? { ...u, requestSent: true } : u)
        );
        break;

      case "friend_request_error":
        addToast(data.message, "error");
        break;

      case "friend_added":
        addToast(`${data.userId} is now your friend! 🎉`, "success");
        break;

      case "friend_request_accepted":
        addToast(`${data.userId} accepted your friend request!`, "success");
        break;

      case "friend_request_rejected":
        addToast(`${data.byUserId} declined your friend request`, "info");
        break;

      case "friend_request_declined":
        break;

      case "status_update":
        setFriends((prev) =>
          prev.map((u) => u.userId === data.userId ? { ...u, status: data.status } : u)
        );
        break;

      case "message":
      case "message_sent": {
        const { conversationId } = data;
        setConversations((prev) => ({
          ...prev,
          [conversationId]: [...(prev[conversationId] || []), data],
        }));
        break;
      }

      default: break;
    }
  }, [addToast]);

  // ── Auth error from WebSocket ──────────────────────────────────────────────
  const handleAuthError = useCallback((msg) => {
    addToast(msg, "error");
    clearSession();
    setAuthToken(null);
    setCurrentUserId("");
    setIsLoggedIn(false);
  }, [addToast]);

  // ── WebSocket ──────────────────────────────────────────────────────────────
  const { isConnected, sendMessage, sendAction } = useWebSocket({
    token: isLoggedIn ? authToken : null,
    onMessage: handleMessage,
    onAuthError: handleAuthError,
  });

  // ── Register ───────────────────────────────────────────────────────────────
  const handleRegister = async () => {
    setAuthError("");
    if (!formUser.trim() || !formEmail.trim() || !formPass) {
      setAuthError("All fields are required"); return;
    }
    if (formPass !== formPass2) {
      setAuthError("Passwords don't match"); return;
    }
    setAuthBusy(true);
    try {
      const result = await registerUser(formUser, formEmail, formPass);
      setAuthToken(result.token);
      setCurrentUserId(result.userId);
      setIsLoggedIn(true);
      addToast("Account created successfully! 🎉", "success");
    } catch (err) {
      setAuthError(err.message);
    }
    setAuthBusy(false);
  };

  // ── Login ──────────────────────────────────────────────────────────────────
  const handleLogin = async () => {
    setAuthError("");
    if (!formUser.trim() || !formPass) {
      setAuthError("Username and password are required"); return;
    }
    setAuthBusy(true);
    try {
      const result = await loginUser(formUser, formPass);
      setAuthToken(result.token);
      setCurrentUserId(result.userId);
      setIsLoggedIn(true);
    } catch (err) {
      setAuthError(err.message);
    }
    setAuthBusy(false);
  };

  // ── Logout ─────────────────────────────────────────────────────────────────
  const handleLogout = () => {
    clearSession();
    setAuthToken(null);
    setCurrentUserId("");
    setIsLoggedIn(false);
    setFriends([]);
    setConversations({});
    setSelectedUser(null);
  };

  // ── Friend actions ─────────────────────────────────────────────────────────
  const handleSearchUser = useCallback((q) => sendAction({ action: "searchUser", query: q }), [sendAction]);
  const handleSendFriendRequest = useCallback((to) => sendAction({ action: "sendFriendRequest", toUserId: to }), [sendAction]);
  const handleAcceptRequest = useCallback((from) => sendAction({ action: "respondFriendRequest", fromUserId: from, accept: true }), [sendAction]);
  const handleRejectRequest = useCallback((from) => sendAction({ action: "respondFriendRequest", fromUserId: from, accept: false }), [sendAction]);

  const handleSendMessage = useCallback((toUserId, message, file = null) => {
    sendMessage(toUserId, message, file);
  }, [sendMessage]);

  useEffect(() => { if (!showAddFriend) setSearchResults([]); }, [showAddFriend]);

  const conversationId = selectedUser
    ? [currentUserId, selectedUser.userId].sort().join("#")
    : null;
  const currentMessages = conversationId ? (conversations[conversationId] || []) : [];

  // ── Loading ────────────────────────────────────────────────────────────────
  if (authLoading) {
    return (
      <div className="login-screen">
        <div className="login-box">
          <div className="login-logo">💬</div>
          <p style={{ color: "#8696a0" }}>Loading...</p>
        </div>
      </div>
    );
  }

  // ── Auth screen ────────────────────────────────────────────────────────────
  if (!isLoggedIn) {
    return (
      <div className="login-screen">
        <div className="login-box">
          <div className="login-logo">💬</div>
          <h1>ChatApp</h1>

          {/* Tab switcher */}
          <div className="auth-tabs">
            <button
              className={`auth-tab ${authTab === "login" ? "active" : ""}`}
              onClick={() => { setAuthTab("login"); setAuthError(""); }}
            >
              Login
            </button>
            <button
              className={`auth-tab ${authTab === "register" ? "active" : ""}`}
              onClick={() => { setAuthTab("register"); setAuthError(""); }}
            >
              Create Account
            </button>
          </div>

          {/* Login form */}
          {authTab === "login" && (
            <>
              <input
                className="login-input" type="text" placeholder="Username"
                value={formUser} onChange={(e) => setFormUser(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLogin()}
                autoFocus
              />
              <input
                className="login-input" type="password" placeholder="Password"
                value={formPass} onChange={(e) => setFormPass(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleLogin()}
              />
              {authError && (
                <div className="login-error"><span className="error-icon">⚠️</span> {authError}</div>
              )}
              <button className="login-btn" onClick={handleLogin} disabled={authBusy}>
                {authBusy ? "Logging in..." : "Login"}
              </button>
              <p className="auth-switch">
                Don't have an account?{" "}
                <span onClick={() => { setAuthTab("register"); setAuthError(""); }}>Create one</span>
              </p>
            </>
          )}

          {/* Register form */}
          {authTab === "register" && (
            <>
              <input
                className="login-input" type="text" placeholder="Choose a username"
                value={formUser} onChange={(e) => setFormUser(e.target.value)}
                autoFocus
              />
              <input
                className="login-input" type="email" placeholder="Email address"
                value={formEmail} onChange={(e) => setFormEmail(e.target.value)}
              />
              <input
                className="login-input" type="password" placeholder="Password"
                value={formPass} onChange={(e) => setFormPass(e.target.value)}
              />
              <input
                className="login-input" type="password" placeholder="Confirm password"
                value={formPass2} onChange={(e) => setFormPass2(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleRegister()}
              />
              {authError && (
                <div className="login-error"><span className="error-icon">⚠️</span> {authError}</div>
              )}
              <button className="login-btn" onClick={handleRegister} disabled={authBusy}>
                {authBusy ? "Creating account..." : "Create Account ✓"}
              </button>
              <p className="auth-switch">
                Already have an account?{" "}
                <span onClick={() => { setAuthTab("login"); setAuthError(""); }}>Login</span>
              </p>
            </>
          )}
        </div>
        <div className="toast-container">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>
          ))}
        </div>
      </div>
    );
  }

  // ── Main chat layout ───────────────────────────────────────────────────────
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="current-user-avatar">{currentUserId[0].toUpperCase()}</div>
          <span className="current-user-name">{currentUserId}</span>
          <span
            className={`ws-dot ${isConnected ? "connected" : "disconnected"}`}
            title={isConnected ? "Connected" : "Reconnecting..."}
          />
          <button className="logout-btn" onClick={handleLogout} title="Logout">⏻</button>
        </div>

        <div className="sidebar-actions">
          <button className="action-btn" onClick={() => setShowAddFriend(true)}>
            <span className="action-icon">+</span> Add Friend
          </button>
          <button className="action-btn" onClick={() => setShowFriendRequests(true)}>
            <span className="action-icon">📥</span> Requests
            {friendRequests.length > 0 && <span className="badge">{friendRequests.length}</span>}
          </button>
        </div>

        <UserList users={friends} selectedUser={selectedUser} onSelectUser={setSelectedUser} />
      </aside>

      <main className="main-content">
        <ChatWindow
          selectedUser={selectedUser}
          messages={currentMessages}
          currentUserId={currentUserId}
          onSendMessage={handleSendMessage}
          isConnected={isConnected}
        />
      </main>

      <AddFriendModal isOpen={showAddFriend} onClose={() => setShowAddFriend(false)}
        onSearch={handleSearchUser} onSendRequest={handleSendFriendRequest} searchResults={searchResults} />
      <FriendRequests isOpen={showFriendRequests} onClose={() => setShowFriendRequests(false)}
        requests={friendRequests} onAccept={handleAcceptRequest} onReject={handleRejectRequest} />

      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>{t.message}</div>
        ))}
      </div>
    </div>
  );
}
