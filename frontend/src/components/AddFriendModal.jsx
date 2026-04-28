/**
 * AddFriendModal.jsx
 * Modal to search for users by name and send friend requests.
 */

import { useState } from "react";

export default function AddFriendModal({ isOpen, onClose, onSearch, onSendRequest, searchResults }) {
  const [query, setQuery] = useState("");

  if (!isOpen) return null;

  const handleSearch = () => {
    const q = query.trim();
    if (q) onSearch(q);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handleSearch();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Add Friend</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          <div className="search-bar">
            <input
              type="text"
              className="search-input"
              placeholder="Search by username..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              autoFocus
            />
            <button className="search-btn" onClick={handleSearch}>Search</button>
          </div>

          <div className="search-results">
            {searchResults.length === 0 && query.trim() && (
              <p className="search-empty">No users found. Try a different name.</p>
            )}

            {searchResults.map((user) => (
              <div key={user.userId} className="search-result-item">
                <div className="user-avatar">{user.userId[0].toUpperCase()}</div>
                <div className="user-info">
                  <span className="user-name">{user.userId}</span>
                  <span className={`user-status ${user.status}`}>
                    {user.status === "online" ? "● Online" : "○ Offline"}
                  </span>
                </div>
                <div className="search-action">
                  {user.isFriend ? (
                    <span className="badge-tag friends-tag">✓ Friends</span>
                  ) : user.requestSent ? (
                    <span className="badge-tag pending-tag">⏳ Sent</span>
                  ) : user.requestReceived ? (
                    <span className="badge-tag received-tag">📥 Pending</span>
                  ) : (
                    <button
                      className="btn-send-request"
                      onClick={() => onSendRequest(user.userId)}
                    >
                      + Add
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
