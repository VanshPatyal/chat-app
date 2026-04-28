/**
 * WebSocket client utility
 * Uses API Gateway Management API to push messages to connected clients.
 *
 * Required env var:
 *   WEBSOCKET_ENDPOINT  e.g. https://abc123.execute-api.us-east-1.amazonaws.com/dev
 */

const { ApiGatewayManagementApiClient, PostToConnectionCommand } = require("@aws-sdk/client-apigatewaymanagementapi");

// Build the endpoint URL (strip trailing slash if present)
const endpoint = (process.env.WEBSOCKET_ENDPOINT || "").replace(/\/$/, "");

// Lazily initialised — reused across Lambda warm invocations
let wsClient;

function getClient() {
  if (!wsClient) {
    wsClient = new ApiGatewayManagementApiClient({ endpoint });
  }
  return wsClient;
}

/**
 * Send a JSON payload to a specific WebSocket connection.
 *
 * @param {string} connectionId - The target connection ID
 * @param {Object} payload      - JavaScript object (will be JSON-serialised)
 * @returns {Promise<void>}
 */
async function sendToConnection(connectionId, payload) {
  const client = getClient();
  const data = JSON.stringify(payload);

  try {
    await client.send(new PostToConnectionCommand({
      ConnectionId: connectionId,
      Data: Buffer.from(data),
    }));
    console.log(`📤 Pushed to ${connectionId}`);
  } catch (err) {
    // 410 Gone means the client has disconnected — safe to ignore
    if (err.$metadata?.httpStatusCode === 410) {
      console.warn(`⚠️  Stale connection ${connectionId} — client already disconnected`);
    } else {
      throw err; // Re-throw unexpected errors
    }
  }
}

module.exports = { sendToConnection };
