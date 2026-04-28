/**
 * MessageList.jsx
 * Renders the scrollable list of chat messages.
 * Supports text messages and file attachments (images, videos, documents).
 */

import { useEffect, useRef, useState } from "react";

export default function MessageList({ messages, currentUserId }) {
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="message-list empty">
        <p>No messages yet. Say hello! 👋</p>
      </div>
    );
  }

  return (
    <div className="message-list">
      {messages.map((msg) => {
        const isMine = msg.fromUserId === currentUserId;
        return (
          <div
            key={msg.messageId}
            className={`message-bubble ${isMine ? "mine" : "theirs"}`}
          >
            {!isMine && (
              <span className="sender-name">{msg.fromUserId}</span>
            )}

            {/* File attachment */}
            {msg.file && <FileAttachment file={msg.file} />}

            {/* Text message (skip if empty and has file) */}
            {msg.message && (
              <p className="message-text">{msg.message}</p>
            )}

            <span className="message-time">
              {formatTime(msg.timestamp)}
            </span>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}

/** Renders a file attachment based on its MIME type */
function FileAttachment({ file }) {
  const [expanded, setExpanded] = useState(false);

  if (!file || !file.data) return null;

  const { name, type, size, data } = file;

  // ── Image ──────────────────────────────────────────────────────────────
  if (type?.startsWith("image/")) {
    return (
      <div className="file-attachment file-image">
        <img
          src={data}
          alt={name}
          className={`attachment-img ${expanded ? "expanded" : ""}`}
          onClick={() => setExpanded(!expanded)}
        />
        <span className="file-meta">{name} · {formatBytes(size)}</span>
      </div>
    );
  }

  // ── Video ──────────────────────────────────────────────────────────────
  if (type?.startsWith("video/")) {
    return (
      <div className="file-attachment file-video">
        <video controls className="attachment-video" preload="metadata">
          <source src={data} type={type} />
          Your browser does not support video playback.
        </video>
        <span className="file-meta">{name} · {formatBytes(size)}</span>
      </div>
    );
  }

  // ── Audio ──────────────────────────────────────────────────────────────
  if (type?.startsWith("audio/")) {
    return (
      <div className="file-attachment file-audio">
        <div className="file-doc-row">
          <span className="file-doc-icon">🎵</span>
          <span className="file-doc-name">{name}</span>
        </div>
        <audio controls className="attachment-audio" preload="metadata">
          <source src={data} type={type} />
        </audio>
        <span className="file-meta">{formatBytes(size)}</span>
      </div>
    );
  }

  // ── Document / Other ───────────────────────────────────────────────────
  return (
    <div className="file-attachment file-doc">
      <a href={data} download={name} className="file-doc-link">
        <span className="file-doc-icon">{getDocIcon(type)}</span>
        <div className="file-doc-info">
          <span className="file-doc-name">{name}</span>
          <span className="file-doc-size">{formatBytes(size)}</span>
        </div>
        <span className="file-download-icon">⬇</span>
      </a>
    </div>
  );
}

function getDocIcon(type) {
  if (!type) return "📄";
  if (type.includes("pdf")) return "📕";
  if (type.includes("zip") || type.includes("rar")) return "🗜️";
  if (type.includes("word") || type.includes("document")) return "📝";
  if (type.includes("sheet") || type.includes("excel")) return "📊";
  if (type.includes("presentation") || type.includes("powerpoint")) return "📽️";
  return "📄";
}

function formatTime(isoString) {
  if (!isoString) return "";
  return new Date(isoString).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes) {
  if (!bytes) return "";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}
