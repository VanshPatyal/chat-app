# 💬 Real-Time Chat App — AWS Serverless

A WhatsApp Web-style chat application built on AWS serverless architecture.  
This repo contains **only application code** — AWS resources must be configured separately.

---

## 📁 Folder Structure

```
chat-app/
│
├── frontend/                         # React application
│   ├── src/
│   │   ├── App.jsx                   # Root component + login screen
│   │   ├── App.css                   # All styles
│   │   ├── index.js                  # React entry point
│   │   ├── hooks/
│   │   │   └── useWebSocket.js       # WS connect/send/reconnect logic
│   │   └── components/
│   │       ├── ChatWindow.jsx        # Header + messages + input
│   │       ├── MessageList.jsx       # Scrollable message bubbles
│   │       ├── MessageInput.jsx      # Textarea + send button
│   │       └── UserList.jsx          # Contact sidebar
│   ├── .env.example                  # Environment variable template
│   └── package.json
│
└── backend/                          # AWS Lambda handlers (Node.js)
    ├── handlers/
    │   ├── connect.js                # $connect route
    │   ├── disconnect.js             # $disconnect route
    │   └── message.js                # sendMessage route
    ├── utils/
    │   ├── dynamo.js                 # DynamoDB CRUD helpers
    │   └── wsClient.js               # API Gateway push helper
    ├── .env.example                  # Environment variable template
    └── package.json
```

---

## ⚙️ Environment Variables

### Backend (Lambda environment variables)

| Variable             | Description                                              | Example                                                    |
|----------------------|----------------------------------------------------------|------------------------------------------------------------|
| `AWS_REGION`         | AWS region where resources are deployed                  | `us-east-1`                                                |
| `WEBSOCKET_ENDPOINT` | HTTP endpoint for pushing to connections                 | `https://abc123.execute-api.us-east-1.amazonaws.com/dev`   |
| `CONNECTIONS_TABLE`  | DynamoDB table for active WebSocket connections          | `ChatConnections`                                          |
| `MESSAGES_TABLE`     | DynamoDB table for stored chat messages                  | `ChatMessages`                                             |
| `USERS_TABLE`        | DynamoDB table for user profile and status               | `ChatUsers`                                                |

### Frontend (.env)

| Variable                    | Description                             | Example                                                   |
|-----------------------------|-----------------------------------------|-----------------------------------------------------------|
| `REACT_APP_WEBSOCKET_URL`   | WebSocket URL from API Gateway stage    | `wss://abc123.execute-api.us-east-1.amazonaws.com/dev`    |

---

## 📦 DynamoDB Table Schemas

### `ChatConnections`
| Attribute      | Type   | Key           | Notes                             |
|----------------|--------|---------------|-----------------------------------|
| `connectionId` | String | Partition key | API Gateway connection ID         |
| `userId`       | String | GSI key       | Index name: `userId-index`        |
| `connectedAt`  | String |               | ISO timestamp                     |
| `ttl`          | Number |               | Unix epoch — auto-expire in 24 hrs|

### `ChatMessages`
| Attribute        | Type   | Key           | Notes                              |
|------------------|--------|---------------|------------------------------------|
| `conversationId` | String | Partition key | Sorted pair e.g. `alice#bob`       |
| `timestamp`      | String | Sort key      | ISO 8601 — enables range queries   |
| `messageId`      | String |               | UUID                               |
| `fromUserId`     | String |               |                                    |
| `toUserId`       | String |               |                                    |
| `message`        | String |               | Message text                       |

### `ChatUsers`
| Attribute   | Type   | Key           | Notes                             |
|-------------|--------|---------------|-----------------------------------|
| `userId`    | String | Partition key |                                   |
| `status`    | String |               | `"online"` \| `"offline"`         |
| `lastSeen`  | String |               | ISO timestamp, set on disconnect  |

---

## 📨 WebSocket Payload Formats

### Client → Server (sending a message)
```json
{
  "action": "sendMessage",
  "toUserId": "bob",
  "message": "Hello Bob!"
}
```
> `action` must match the route key configured in API Gateway.

### Server → Client (incoming message)
```json
{
  "type": "message",
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "fromUserId": "alice",
  "toUserId": "bob",
  "message": "Hello Bob!",
  "conversationId": "alice#bob",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

### Server → Client (message confirmed, echoed to sender)
```json
{
  "type": "message_sent",
  "messageId": "550e8400-e29b-41d4-a716-446655440000",
  "fromUserId": "alice",
  "toUserId": "bob",
  "message": "Hello Bob!",
  "conversationId": "alice#bob",
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

### Server → Client (status update)
```json
{
  "type": "status_update",
  "userId": "alice",
  "status": "offline"
}
```

### WebSocket Connection URL
```
wss://<api-id>.execute-api.<region>.amazonaws.com/<stage>?userId=alice
```

---

## 🚀 Quick Start

### Backend
```bash
cd chat-app/backend
npm install
# Deploy each handler/ file to its respective Lambda function
```

### Frontend
```bash
cd chat-app/frontend
cp .env.example .env
# Fill in REACT_APP_WEBSOCKET_URL
npm install
npm start        # Dev server at http://localhost:3000
npm run build    # Production build → upload to S3
```

---

## 🔁 API Gateway Route Mapping

| Route Key      | Lambda Handler         |
|----------------|------------------------|
| `$connect`     | `handlers/connect.js`  |
| `$disconnect`  | `handlers/disconnect.js` |
| `sendMessage`  | `handlers/message.js`  |

---

## 🔄 Reconnection Logic

The `useWebSocket` hook implements exponential backoff:
- Attempt 1: waits 1 second
- Attempt 2: waits 2 seconds
- Attempt 3: waits 4 seconds
- ...up to 5 attempts, then stops

Reconnection is skipped on manual/intentional disconnects (WebSocket close code `1000`).
