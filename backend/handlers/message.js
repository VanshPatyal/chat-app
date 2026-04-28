/**
 * sendMessage route handler
 * Triggered when a client sends a message over WebSocket.
 *
 * Expected payload from client:
 * {
 *   "action": "sendMessage",
 *   "toUserId": "bob",
 *   "message": "Hello!"
 * }
 */

const { v4: uuidv4 } = require("uuid");
const { saveMessage, getConnectionByUserId, getConnectionById } = require("../utils/dynamo");
const { sendToConnection } = require("../utils/wsClient");

exports.handler = async (event) => {
  const connectionId = event.requestContext.connectionId;

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: "Invalid JSON payload" };
  }

  const { toUserId, message } = body;

  if (!toUserId || !message) {
    return { statusCode: 400, body: "Missing toUserId or message" };
  }

  try {
    // 1. Find out who sent this message (look up sender by connectionId)
    const senderConnection = await getConnectionById(connectionId);
    if (!senderConnection) {
      return { statusCode: 403, body: "Unknown sender" };
    }

    const fromUserId = senderConnection.userId;
    const messageId = uuidv4();
    const timestamp = new Date().toISOString();

    // 2. Build the message object
    const chatMessage = {
      messageId,
      fromUserId,
      toUserId,
      message,
      timestamp,
      conversationId: [fromUserId, toUserId].sort().join("#"), // e.g. "alice#bob"
    };

    // 3. Save message to DynamoDB Messages table
    await saveMessage(chatMessage);

    // 4. Deliver to recipient if they are online
    const recipientConnection = await getConnectionByUserId(toUserId);

    if (recipientConnection) {
      await sendToConnection(recipientConnection.connectionId, {
        type: "message",
        ...chatMessage,
      });
    }

    // 5. Echo back to sender with confirmed status
    await sendToConnection(connectionId, {
      type: "message_sent",
      ...chatMessage,
    });

    console.log(`📨 Message sent: ${fromUserId} → ${toUserId}`);
    return { statusCode: 200, body: "Message sent" };
  } catch (err) {
    console.error("❌ sendMessage error:", err);
    return { statusCode: 500, body: "Failed to send message" };
  }
};
