# Chat App

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)
![WebSockets](https://img.shields.io/badge/WebSockets-Enabled-010101?logo=socket.io)
![AWS](https://img.shields.io/badge/AWS-Serverless-FF9900?logo=amazonaws)

A real-time chat application built with React on the frontend and a Node.js backend with WebSocket support. The project supports local development and can also be extended to a serverless AWS deployment using API Gateway, Lambda, and DynamoDB.

## Live Local Access

When running locally, open these URLs in your browser:

- Frontend: http://localhost:3000
- Backend API: http://localhost:8085

## Features

- User registration and login flow
- Real-time chat using WebSockets
- Friend/user list and active conversation UI
- Online/offline presence updates
- Persistent message handling for local and cloud storage
- Responsive front-end experience
- AWS-ready architecture for scaling and deployment

## Tech Stack

- Frontend: React, JavaScript, CSS
- Backend: Node.js, Express
- Real-time layer: WebSockets
- Cloud-ready services: AWS Lambda, API Gateway, DynamoDB

## Project Structure

```text
chat-app/
├── backend/
│   ├── handlers/
│   ├── utils/
│   ├── .env.example
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── src/
│   ├── .env.example
│   ├── package.json
│   └── public/
├── README.md
├── README_WORKING.md
├── SETUP_GUIDE.md
├── TODO.md
└── .gitignore
```

## Quick Start

### 1. Install backend dependencies

```bash
cd chat-app/backend
npm install
```

### 2. Install frontend dependencies

```bash
cd ../frontend
npm install
```

### 3. Configure environment variables

Copy and update the env files:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

For local development, use:

```env
# frontend/.env
REACT_APP_WEBSOCKET_URL=ws://localhost:8085
```

### 4. Start the backend

```bash
cd chat-app/backend
npm start
```

The backend should be running at:

- http://localhost:8085

### 5. Start the frontend

Open a second terminal:

```bash
cd chat-app/frontend
npm start
```

The frontend should load at:

- http://localhost:3000

## Environment Variables

### Backend

| Variable | Description | Example |
|---|---|---|
| `AWS_REGION` | AWS region for deployment | `us-east-1` |
| `WEBSOCKET_ENDPOINT` | API Gateway endpoint URL | `https://abc123.execute-api.us-east-1.amazonaws.com/dev` |
| `CONNECTIONS_TABLE` | Active connection tracking table | `ChatConnections` |
| `MESSAGES_TABLE` | Stored chat messages table | `ChatMessages` |
| `USERS_TABLE` | User status/profile table | `ChatUsers` |

### Frontend

| Variable | Description | Example |
|---|---|---|
| `REACT_APP_WEBSOCKET_URL` | WebSocket endpoint | `ws://localhost:8085` or `wss://...amazonaws.com/dev` |

## AWS Deployment Notes

This app is designed to be AWS-ready, with support for:

- API Gateway WebSocket API
- Lambda handlers for connect/disconnect/message events
- DynamoDB tables for connections, users, and messages
- Frontend hosted via a static site or React build deployment

For a full deployment walkthrough, see:

- [SETUP_GUIDE.md](SETUP_GUIDE.md)
- [README_WORKING.md](README_WORKING.md)
- [TODO.md](TODO.md)

## Usage

1. Open http://localhost:3000
2. Register a new account or sign in
3. Start a chat with a user from the list
4. Send messages in real time

## Notes

- The backend local server uses port `8085`
- The frontend local app uses port `3000`
- For AWS deployment, replace the WebSocket URL in the frontend `.env` file with the deployed API Gateway WebSocket URL

## Summary

This project demonstrates a practical real-time messaging platform with modern front-end interactions and an architecture that can scale into a serverless AWS environment. It is a strong starting point for learning WebSockets, full-stack application design, and cloud deployment workflows.
