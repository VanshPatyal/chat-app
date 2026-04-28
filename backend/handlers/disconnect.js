/**
 * $disconnect handler
 * Triggered when a client closes the WebSocket connection.
 * Removes the connection from DynamoDB and marks user as offline.
 */

const { deleteConnection, getConnectionById, updateUserStatus } = require("../utils/dynamo");

exports.handler = async (event) => {
  const connectionId = event.requestContext.connectionId;

  try {
    // 1. Look up who this connection belongs to
    const connection = await getConnectionById(connectionId);

    if (connection) {
      // 2. Mark user as offline in Users table
      await updateUserStatus({
        userId: connection.userId,
        status: "offline",
        lastSeen: new Date().toISOString(),
      });

      console.log(`👋 Disconnected: userId=${connection.userId}`);
    }

    // 3. Remove the connection record from Connections table
    await deleteConnection(connectionId);

    return { statusCode: 200, body: "Disconnected" };
  } catch (err) {
    console.error("❌ Disconnect error:", err);
    return { statusCode: 500, body: "Failed to disconnect" };
  }
};
