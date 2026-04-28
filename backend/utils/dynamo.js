/**
 * DynamoDB utility functions
 * All table names are read from environment variables.
 *
 * Tables required:
 *   CONNECTIONS_TABLE  - stores active WebSocket connections
 *   MESSAGES_TABLE     - stores chat messages
 *   USERS_TABLE        - stores user info and online status
 */

const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  DeleteCommand,
  QueryCommand,
  UpdateCommand,
} = require("@aws-sdk/lib-dynamodb");

// Initialise DynamoDB client
const client = new DynamoDBClient({ region: process.env.AWS_REGION || "us-east-1" });
const db = DynamoDBDocumentClient.from(client);

const CONNECTIONS_TABLE = process.env.CONNECTIONS_TABLE;
const MESSAGES_TABLE    = process.env.MESSAGES_TABLE;
const USERS_TABLE       = process.env.USERS_TABLE;

// ─── CONNECTIONS ──────────────────────────────────────────────────────────────

/**
 * Save a new WebSocket connection.
 * @param {Object} params
 * @param {string} params.connectionId - API Gateway connection ID
 * @param {string} params.userId       - User identifier
 */
async function saveConnection({ connectionId, userId }) {
  await db.send(new PutCommand({
    TableName: CONNECTIONS_TABLE,
    Item: {
      connectionId,  // Partition key
      userId,
      connectedAt: new Date().toISOString(),
      // TTL: auto-expire stale connections after 24 hours
      ttl: Math.floor(Date.now() / 1000) + 86400,
    },
  }));
}

/**
 * Delete a WebSocket connection record.
 * @param {string} connectionId
 */
async function deleteConnection(connectionId) {
  await db.send(new DeleteCommand({
    TableName: CONNECTIONS_TABLE,
    Key: { connectionId },
  }));
}

/**
 * Get connection record by connectionId.
 * @param {string} connectionId
 * @returns {Object|null}
 */
async function getConnectionById(connectionId) {
  const result = await db.send(new GetCommand({
    TableName: CONNECTIONS_TABLE,
    Key: { connectionId },
  }));
  return result.Item || null;
}

/**
 * Get connection record by userId (uses a GSI: userId-index).
 * Assumes a GSI named "userId-index" on CONNECTIONS_TABLE with userId as key.
 * @param {string} userId
 * @returns {Object|null}
 */
async function getConnectionByUserId(userId) {
  const result = await db.send(new QueryCommand({
    TableName: CONNECTIONS_TABLE,
    IndexName: "userId-index",           // GSI name — configure this in AWS console
    KeyConditionExpression: "userId = :uid",
    ExpressionAttributeValues: { ":uid": userId },
    Limit: 1,
  }));
  return result.Items?.[0] || null;
}

// ─── MESSAGES ─────────────────────────────────────────────────────────────────

/**
 * Save a chat message to DynamoDB.
 * Table schema:
 *   Partition key: conversationId  (e.g. "alice#bob")
 *   Sort key:      timestamp       (ISO 8601 string)
 *
 * @param {Object} chatMessage
 */
async function saveMessage(chatMessage) {
  await db.send(new PutCommand({
    TableName: MESSAGES_TABLE,
    Item: chatMessage,
  }));
}

/**
 * Retrieve messages for a conversation, sorted by time (newest first).
 * @param {string} conversationId  e.g. "alice#bob"
 * @param {number} limit           Max messages to return (default: 50)
 * @returns {Array}
 */
async function getMessages(conversationId, limit = 50) {
  const result = await db.send(new QueryCommand({
    TableName: MESSAGES_TABLE,
    KeyConditionExpression: "conversationId = :cid",
    ExpressionAttributeValues: { ":cid": conversationId },
    ScanIndexForward: false, // newest first
    Limit: limit,
  }));
  return result.Items || [];
}

// ─── USERS ────────────────────────────────────────────────────────────────────

/**
 * Update a user's online/offline status.
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.status    "online" | "offline"
 * @param {string} [params.lastSeen] ISO timestamp (only for offline)
 */
async function updateUserStatus({ userId, status, lastSeen }) {
  const updateExpr = lastSeen
    ? "SET #s = :status, lastSeen = :lastSeen"
    : "SET #s = :status";

  const exprValues = lastSeen
    ? { ":status": status, ":lastSeen": lastSeen }
    : { ":status": status };

  await db.send(new UpdateCommand({
    TableName: USERS_TABLE,
    Key: { userId },
    UpdateExpression: updateExpr,
    ExpressionAttributeNames: { "#s": "status" }, // "status" is a reserved word
    ExpressionAttributeValues: exprValues,
  }));
}

module.exports = {
  saveConnection,
  deleteConnection,
  getConnectionById,
  getConnectionByUserId,
  saveMessage,
  getMessages,
  updateUserStatus,
};
