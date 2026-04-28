/**
 * MessageInput.jsx
 * Text input bar with file attachment support.
 * Supports Enter key to send, paperclip for files.
 */

import { useState, useRef } from "react";

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15MB

export default function MessageInput({ onSend, disabled }) {
  const [text, setText] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const fileInputRef = useRef(null);

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed && !selectedFile) return;
    onSend(trimmed, selectedFile);
    setText("");
    setSelectedFile(null);
    setFileError("");
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileSelect = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Reset input so same file can be re-selected
    e.target.value = "";

    if (file.size > MAX_FILE_SIZE) {
      setFileError(`File too large (max ${MAX_FILE_SIZE / 1024 / 1024}MB)`);
      setTimeout(() => setFileError(""), 3000);
      return;
    }

    setFileError("");

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile({
        name: file.name,
        type: file.type,
        size: file.size,
        data: reader.result, // data:... URL
      });
    };
    reader.readAsDataURL(file);
  };

  const removeFile = () => {
    setSelectedFile(null);
    setFileError("");
  };

  const getFileIcon = (type) => {
    if (!type) return "📄";
    if (type.startsWith("image/")) return "🖼️";
    if (type.startsWith("video/")) return "🎬";
    if (type.startsWith("audio/")) return "🎵";
    if (type.includes("pdf")) return "📕";
    if (type.includes("zip") || type.includes("rar") || type.includes("tar")) return "🗜️";
    if (type.includes("word") || type.includes("document")) return "📝";
    if (type.includes("sheet") || type.includes("excel")) return "📊";
    if (type.includes("presentation") || type.includes("powerpoint")) return "📽️";
    return "📄";
  };

  const formatSize = (bytes) => {
    if (!bytes) return "";
    const k = 1024;
    const sizes = ["B", "KB", "MB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  const canSend = !disabled && (text.trim() || selectedFile);

  return (
    <div className="message-input-wrapper">
      {/* File preview bar */}
      {selectedFile && (
        <div className="file-preview-bar">
          <div className="file-preview-content">
            {selectedFile.type?.startsWith("image/") ? (
              <img
                src={selectedFile.data}
                alt={selectedFile.name}
                className="file-preview-thumb"
              />
            ) : (
              <span className="file-preview-icon">{getFileIcon(selectedFile.type)}</span>
            )}
            <div className="file-preview-info">
              <span className="file-preview-name">{selectedFile.name}</span>
              <span className="file-preview-size">{formatSize(selectedFile.size)}</span>
            </div>
          </div>
          <button className="file-preview-remove" onClick={removeFile}>✕</button>
        </div>
      )}

      {/* Error message */}
      {fileError && (
        <div className="file-error">{fileError}</div>
      )}

      {/* Input bar */}
      <div className="message-input-bar">
        {/* Paperclip button */}
        <button
          className="attach-btn"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          title="Attach file"
        >
          📎
        </button>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          className="file-input-hidden"
          onChange={handleFileSelect}
          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar"
        />

        <textarea
          className="message-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? "Select a user to chat..." : selectedFile ? "Add a caption..." : "Type a message..."}
          disabled={disabled}
          rows={1}
        />
        <button
          className="send-btn"
          onClick={handleSend}
          disabled={!canSend}
        >
          Send
        </button>
      </div>
    </div>
  );
}
