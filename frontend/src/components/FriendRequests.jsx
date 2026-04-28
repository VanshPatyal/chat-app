/**
 * FriendRequests.jsx
 * Modal showing incoming friend requests with Accept/Reject buttons.
 */

export default function FriendRequests({ isOpen, onClose, requests, onAccept, onReject }) {
  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Friend Requests</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          {requests.length === 0 ? (
            <div className="requests-empty">
              <span className="empty-icon-sm">📭</span>
              <p>No pending friend requests</p>
            </div>
          ) : (
            <div className="requests-list">
              {requests.map((req) => (
                <div key={req.id} className="request-item">
                  <div className="user-avatar">{req.from[0].toUpperCase()}</div>
                  <div className="user-info">
                    <span className="user-name">{req.from}</span>
                    <span className={`user-status ${req.status}`}>
                      {req.status === "online" ? "● Online" : "○ Offline"}
                    </span>
                  </div>
                  <div className="request-actions">
                    <button
                      className="btn-accept"
                      onClick={() => onAccept(req.from)}
                      title="Accept"
                    >
                      ✓
                    </button>
                    <button
                      className="btn-reject"
                      onClick={() => onReject(req.from)}
                      title="Reject"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
