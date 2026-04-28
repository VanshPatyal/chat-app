/**
 * $connect handler
 * Triggered when a client opens a WebSocket connection.
 * Saves the connectionId and userId to DynamoDB.
 *
 * Expected query string params: ?userId=alice
 */

const { saveConnection, updateUserStatus } = require("../utils/dynamo");

exports.handler = async (event) => {
  const connectionId = event.requestContext.connectionId;

  // userId is passed as a query param when connecting:
  // wss://your-api.execute-api.region.amazonaws.com/dev?userId=alice
  const userId = event.queryStringParameters?.userId;

  if (!userId) {
    console.warn("Connection rejected: missing userId");
    return { statusCode: 400, body: "Missing userId" };
  }

  try {
    // 1. Save connection record to DynamoDB Connections table
    await saveConnection({ connectionId, userId });

    // 2. Mark user as online in the Users table
   // await updateUserStatus({ userId, status: "online" });

    console.log(`✅ Connected: userId=${userId}, connectionId=${connectionId}`);
    return { statusCode: 200, body: "Connected" };
  } catch (err) {
    console.error("❌ Connect error:", err);
    return { statusCode: 500, body: "Failed to connect" };
  }
};
