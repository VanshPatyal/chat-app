/**
 * UserList.jsx
 * Left sidebar showing friends and their online/offline status.
 */

export default function UserList({ users, selectedUser, onSelectUser }) {
  return (
    <div className="user-list">
      <div className="user-list-header">
        <h2>Chats</h2>
      </div>

      {users.length === 0 && (
        <p className="no-users">
          No friends yet. Click "+ Add Friend" above to find people!
        </p>
      )}

      {users.map((user) => (
        <div
          key={user.userId}
          className={`user-item ${selectedUser?.userId === user.userId ? "selected" : ""}`}
          onClick={() => onSelectUser(user)}
        >
          {/* Avatar with first letter of userId */}
          <div className="user-avatar">
            {user.userId[0].toUpperCase()}
          </div>

          <div className="user-info">
            <span className="user-name">{user.userId}</span>
            <span className={`user-status ${user.status}`}>
              {user.status === "online" ? "● Online" : "○ Offline"}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
