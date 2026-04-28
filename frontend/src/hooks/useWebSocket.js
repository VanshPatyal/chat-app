/**
 * useWebSocket.js
 * Custom React hook — token-based WebSocket connection with auto-reconnect.
 */

import { useEffect, useRef, useCallback, useState } from "react";

// Auto-detect WebSocket URL from browser location (works on any domain)
function getWebSocketURL() {
  if (process.env.REACT_APP_WEBSOCKET_URL) return process.env.REACT_APP_WEBSOCKET_URL;
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}`;
}
const WEBSOCKET_URL = getWebSocketURL();
const MAX_RETRIES   = 5;
const BASE_DELAY_MS = 1000;

export function useWebSocket({ token, onMessage, onAuthError }) {
  const socketRef     = useRef(null);
  const retryCountRef = useRef(0);
  const retryTimerRef = useRef(null);
  const isMountedRef  = useRef(true);

  const onMessageRef   = useRef(onMessage);
  const onAuthErrorRef = useRef(onAuthError);
  useEffect(() => { onMessageRef.current = onMessage; }, [onMessage]);
  useEffect(() => { onAuthErrorRef.current = onAuthError; }, [onAuthError]);

  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!token) return;
    if (!WEBSOCKET_URL) {
      console.error("❌ WEBSOCKET_URL is undefined (check .env)");
      return;
    }

    isMountedRef.current = true;
    retryCountRef.current = 0;

    function connect() {
      if (!isMountedRef.current) return;

      if (socketRef.current) {
        try {
          socketRef.current.onclose = null;
          socketRef.current.close(1000, "Reconnecting");
        } catch (_) { /* ignore */ }
      }

      const wsUrl = `${WEBSOCKET_URL}?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      socketRef.current = ws;

      ws.onopen = () => {
        if (!isMountedRef.current) { ws.close(1000); return; }
        console.log("✅ WebSocket connected");
        setIsConnected(true);
        retryCountRef.current = 0;
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "auth_error") {
            onAuthErrorRef.current?.(data.message);
            return;
          }
          onMessageRef.current?.(data);
        } catch (err) {
          console.error("❌ Failed to parse message:", err);
        }
      };

      ws.onclose = (event) => {
        setIsConnected(false);
        console.warn("🔌 WebSocket closed. Code:", event.code);

        // Don't reconnect on intentional close, auth errors, or unmount
        if (!isMountedRef.current || event.code === 1000 ||
            event.code === 4001 || event.code === 4002 || event.code === 4003) return;

        scheduleReconnect();
      };

      ws.onerror = (err) => {
        console.error("❌ WebSocket error:", err);
      };
    }

    function scheduleReconnect() {
      if (retryCountRef.current >= MAX_RETRIES) return;
      const delay = BASE_DELAY_MS * Math.pow(2, retryCountRef.current);
      retryCountRef.current += 1;
      console.log(`🔄 Reconnecting in ${delay}ms (attempt ${retryCountRef.current})`);
      retryTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) connect();
      }, delay);
    }

    connect();

    return () => {
      isMountedRef.current = false;
      clearTimeout(retryTimerRef.current);
      if (socketRef.current) {
        socketRef.current.onclose = null;
        socketRef.current.close(1000, "Component unmounted");
        socketRef.current = null;
      }
    };
  }, [token]);

  const sendAction = useCallback((payload) => {
    const ws = socketRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const sendMessage = useCallback((toUserId, message, file = null) => {
    const payload = { action: "sendMessage", toUserId, message };
    if (file) payload.file = file;
    return sendAction(payload);
  }, [sendAction]);

  return { isConnected, sendMessage, sendAction };
}