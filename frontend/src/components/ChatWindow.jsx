/**
 * ChatWindow.jsx
 * Combines the message list and input bar for a selected conversation.
 */

import MessageList from "./MessageList";
import MessageInput from "./MessageInput";

export default function ChatWindow({
  selectedUser,
  messages,
  currentUserId,
  onSendMessage,
  isConnected,
}) {
  if (!selectedUser) {
    return (
      <div className="chat-window empty-state">
        <div className="empty-icon">💬</div>
        <h2>Select a contact to start chatting</h2>
        <p>Your messages will appear here</p>
      </div>
    );
  }

  return (
    <div className="chat-window">
      {/* Chat header */}
      <div className="chat-header">
        <div className="chat-header-avatar">
          {selectedUser.userId[0].toUpperCase()}
        </div>
        <div className="chat-header-info">
          <span className="chat-header-name">{selectedUser.userId}</span>
          <span className={`chat-header-status ${selectedUser.status}`}>
            {selectedUser.status === "online" ? "Online" : "Offline"}
          </span>
        </div>
        {/* WebSocket connection indicator */}
        <div className={`ws-indicator ${isConnected ? "connected" : "disconnected"}`}>
          {isConnected ? "● Connected" : "○ Reconnecting..."}
        </div>
      </div>

      {/* Messages */}
      <MessageList
        messages={messages}
        currentUserId={currentUserId}
      />

      {/* Input bar */}
      <MessageInput
        onSend={(text, file) => onSendMessage(selectedUser.userId, text, file)}
        disabled={!isConnected}
      />
    </div>
  );
}
