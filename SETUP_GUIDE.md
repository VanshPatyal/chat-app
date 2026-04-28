# 🚀 Complete Setup Guide — Real-Time Chat App on AWS

Follow every step in order. Each section builds on the previous one.
Estimated time: **60–90 minutes** for a first-time AWS user.

---

## PART 0 — Install tools on your laptop

You need these installed before anything else.

### 0.1 — Node.js (v18 or higher)
1. Go to https://nodejs.org
2. Download the **LTS** version and install it
3. Verify in your terminal:
   ```bash
   node --version   # should print v18.x.x or higher
   npm --version    # should print 9.x.x or higher
   ```

### 0.2 — AWS CLI
The AWS CLI lets you talk to AWS from your terminal.

**Windows:**
- Download from: https://awscli.amazonaws.com/AWSCLIV2.msi
- Run the installer

**Mac:**
```bash
brew install awscli
```

**Linux:**
```bash
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install
```

Verify:
```bash
aws --version   # should print aws-cli/2.x.x
```

### 0.3 — Git (optional but recommended)
- https://git-scm.com/downloads

---

## PART 1 — Create an AWS account

> Skip this if you already have an AWS account.

1. Go to https://aws.amazon.com and click **Create an AWS Account**
2. Enter your email, set a root password
3. Choose the **Free Tier** (personal account)
4. Enter a credit card (required, but free tier covers everything in this guide)
5. Verify your phone number
6. Choose **Basic support** (free)
7. Sign in to the **AWS Console** at https://console.aws.amazon.com

---

## PART 2 — Create an IAM user (do NOT use root account)

The root account is too powerful for daily use. Create a dedicated user.

1. In the AWS Console search bar, type **IAM** and click it
2. In the left sidebar, click **Users** → **Create user**
3. Username: `chat-app-admin` → click **Next**
4. Select **Attach policies directly**
5. Search for and check these policies:
   - `AmazonDynamoDBFullAccess`
   - `AmazonAPIGatewayAdministrator`
   - `AWSLambda_FullAccess`
   - `IAMFullAccess`
   - `AmazonS3FullAccess`
6. Click **Next** → **Create user**
7. Click the user you just created → **Security credentials** tab
8. Scroll to **Access keys** → **Create access key**
9. Choose **Command Line Interface (CLI)** → confirm → **Next** → **Create**
10. ⚠️ **IMPORTANT**: Copy both values now — you won't see the secret again:
    - Access key ID (looks like: `AKIAIOSFODNN7EXAMPLE`)
    - Secret access key (looks like: `wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY`)

---

## PART 3 — Configure AWS CLI on your laptop

Run this in your terminal:
```bash
aws configure
```

It will ask 4 questions:
```
AWS Access Key ID:      → paste your Access key ID
AWS Secret Access Key:  → paste your Secret access key
Default region name:    → type: us-east-1
Default output format:  → type: json
```

Test it works:
```bash
aws sts get-caller-identity
```
You should see your account ID printed. If you do, the CLI is working. ✅

---

## PART 4 — Create DynamoDB Tables

You need 3 tables. Run each command in your terminal exactly as shown.

### Table 1: ChatConnections
```bash
aws dynamodb create-table \
  --table-name ChatConnections \
  --attribute-definitions \
    AttributeName=connectionId,AttributeType=S \
    AttributeName=userId,AttributeType=S \
  --key-schema \
    AttributeName=connectionId,KeyType=HASH \
  --global-secondary-indexes '[
    {
      "IndexName": "userId-index",
      "KeySchema": [{"AttributeName":"userId","KeyType":"HASH"}],
      "Projection": {"ProjectionType":"ALL"},
      "ProvisionedThroughput": {"ReadCapacityUnits":5,"WriteCapacityUnits":5}
    }
  ]' \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5 \
  --region us-east-1
```

Enable TTL (auto-deletes stale connections):
```bash
aws dynamodb update-time-to-live \
  --table-name ChatConnections \
  --time-to-live-specification "Enabled=true, AttributeName=ttl" \
  --region us-east-1
```

### Table 2: ChatMessages
```bash
aws dynamodb create-table \
  --table-name ChatMessages \
  --attribute-definitions \
    AttributeName=conversationId,AttributeType=S \
    AttributeName=timestamp,AttributeType=S \
  --key-schema \
    AttributeName=conversationId,KeyType=HASH \
    AttributeName=timestamp,KeyType=RANGE \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5 \
  --region us-east-1
```

### Table 3: ChatUsers
```bash
aws dynamodb create-table \
  --table-name ChatUsers \
  --attribute-definitions \
    AttributeName=userId,AttributeType=S \
  --key-schema \
    AttributeName=userId,KeyType=HASH \
  --provisioned-throughput ReadCapacityUnits=5,WriteCapacityUnits=5 \
  --region us-east-1
```

Verify all 3 tables exist:
```bash
aws dynamodb list-tables --region us-east-1
```
You should see: `ChatConnections`, `ChatMessages`, `ChatUsers` ✅

---

## PART 5 — Create IAM Role for Lambda

Lambda needs permission to access DynamoDB and API Gateway.

### 5.1 — Create the role
```bash
aws iam create-role \
  --role-name ChatAppLambdaRole \
  --assume-role-policy-document '{
    "Version":"2012-10-17",
    "Statement":[{
      "Effect":"Allow",
      "Principal":{"Service":"lambda.amazonaws.com"},
      "Action":"sts:AssumeRole"
    }]
  }'
```

### 5.2 — Attach policies to the role
```bash
aws iam attach-role-policy \
  --role-name ChatAppLambdaRole \
  --policy-arn arn:aws:iam::aws:policy/AmazonDynamoDBFullAccess

aws iam attach-role-policy \
  --role-name ChatAppLambdaRole \
  --policy-arn arn:aws:iam::aws:policy/AmazonAPIGatewayInvokeFullAccess

aws iam attach-role-policy \
  --role-name ChatAppLambdaRole \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
```

### 5.3 — Get the Role ARN (save this — you'll need it in Part 6)
```bash
aws iam get-role --role-name ChatAppLambdaRole --query 'Role.Arn' --output text
```
Output looks like: `arn:aws:iam::123456789012:role/ChatAppLambdaRole`
📋 **Copy this value.**

---

## PART 6 — Package and Deploy Lambda Functions

### 6.1 — Install backend dependencies
```bash
cd chat-app/backend
npm install
```

### 6.2 — Create deployment ZIP files

**Windows (PowerShell):**
```powershell
# From inside chat-app/backend/
Compress-Archive -Path * -DestinationPath ../connect.zip
```

**Mac/Linux:**
```bash
# From inside chat-app/backend/
zip -r ../connect.zip .
cp ../connect.zip ../disconnect.zip
cp ../connect.zip ../message.zip
```

> All 3 Lambda functions use the same zip — AWS just calls different handler entry points.

### 6.3 — Deploy the 3 Lambda functions

Replace `YOUR_ROLE_ARN` with the ARN you copied in step 5.3.

```bash
# $connect handler
aws lambda create-function \
  --function-name chat-connect \
  --runtime nodejs18.x \
  --role YOUR_ROLE_ARN \
  --handler handlers/connect.handler \
  --zip-file fileb://../connect.zip \
  --region us-east-1

# $disconnect handler
aws lambda create-function \
  --function-name chat-disconnect \
  --runtime nodejs18.x \
  --role YOUR_ROLE_ARN \
  --handler handlers/disconnect.handler \
  --zip-file fileb://../disconnect.zip \
  --region us-east-1

# sendMessage handler
aws lambda create-function \
  --function-name chat-message \
  --runtime nodejs18.x \
  --role YOUR_ROLE_ARN \
  --handler handlers/message.handler \
  --zip-file fileb://../message.zip \
  --region us-east-1
```

### 6.4 — Set environment variables on each Lambda

Replace `YOUR_WEBSOCKET_ENDPOINT` with your actual endpoint (you'll get this in Part 7 — come back and run these after).

```bash
# Set env vars on chat-connect
aws lambda update-function-configuration \
  --function-name chat-connect \
  --environment Variables="{
    CONNECTIONS_TABLE=ChatConnections,
    MESSAGES_TABLE=ChatMessages,
    USERS_TABLE=ChatUsers,
    WEBSOCKET_ENDPOINT=YOUR_WEBSOCKET_ENDPOINT
  }" \
  --region us-east-1

# Set env vars on chat-disconnect
aws lambda update-function-configuration \
  --function-name chat-disconnect \
  --environment Variables="{
    CONNECTIONS_TABLE=ChatConnections,
    MESSAGES_TABLE=ChatMessages,
    USERS_TABLE=ChatUsers,
    WEBSOCKET_ENDPOINT=YOUR_WEBSOCKET_ENDPOINT
  }" \
  --region us-east-1

# Set env vars on chat-message
aws lambda update-function-configuration \
  --function-name chat-message \
  --environment Variables="{
    CONNECTIONS_TABLE=ChatConnections,
    MESSAGES_TABLE=ChatMessages,
    USERS_TABLE=ChatUsers,
    WEBSOCKET_ENDPOINT=YOUR_WEBSOCKET_ENDPOINT
  }" \
  --region us-east-1
```

---

## PART 7 — Create API Gateway WebSocket API

This is done in the AWS Console (easier than CLI for WebSocket APIs).

### 7.1 — Create the API
1. Go to **AWS Console** → search **API Gateway** → click it
2. Click **Create API**
3. Choose **WebSocket API** → click **Build**
4. API name: `ChatWebSocketAPI`
5. Route selection expression: `$request.body.action`
   _(This tells API Gateway to look at the `action` field in each message)_
6. Click **Next**

### 7.2 — Add routes
On the routes screen, you'll see `$connect` and `$disconnect` already listed. Add one more:
1. Click **Add route**
2. Route key: `sendMessage`
3. Click **Next**

### 7.3 — Attach Lambda integrations
For each route, set the integration to your Lambda function:

| Route         | Lambda function    |
|---------------|--------------------|
| `$connect`    | `chat-connect`     |
| `$disconnect` | `chat-disconnect`  |
| `sendMessage` | `chat-message`     |

Steps for each:
1. Select the route from the list
2. Under **Integration**, click **Edit**
3. Integration type: **Lambda function**
4. Select your function from the dropdown
5. Check **Grant API Gateway permission to invoke Lambda** → Save

Click **Next**.

### 7.4 — Deploy the stage
1. Stage name: `dev`
2. Click **Next** → **Create and deploy**

### 7.5 — Copy your WebSocket URL
After deploying, you'll see two URLs:
- **WebSocket URL**: `wss://abc123.execute-api.us-east-1.amazonaws.com/dev`  ← Use this in the frontend `.env`
- **Connection URL**: `https://abc123.execute-api.us-east-1.amazonaws.com/dev`  ← Use this as `WEBSOCKET_ENDPOINT` in Lambda env vars

📋 **Copy both URLs now.**

### 7.6 — Go back and update Lambda env vars
Now that you have the Connection URL, go back to **Part 6.4** and run those commands, replacing `YOUR_WEBSOCKET_ENDPOINT` with the **Connection URL** (the `https://` one).

---

## PART 8 — Run the Frontend Locally

```bash
cd chat-app/frontend

# 1. Install dependencies
npm install

# 2. Create your .env file
cp .env.example .env
```

Open `.env` in a text editor and fill it in:
```
REACT_APP_WEBSOCKET_URL=wss://abc123.execute-api.us-east-1.amazonaws.com/dev
```
(Use the `wss://` WebSocket URL from Part 7.5)

```bash
# 3. Start the dev server
npm start
```

Your browser will open at **http://localhost:3000** 🎉

---

## PART 9 — Test the App

### 9.1 — Basic test
1. Open **http://localhost:3000** in two different browser windows (or tabs)
2. Window 1: log in as `alice`
3. Window 2: log in as `bob`
4. In Window 1: click on `bob` in the contact list, type a message, press Enter
5. The message should appear in Window 2 instantly ✅

### 9.2 — Check DynamoDB (verify data is being saved)
```bash
# See active connections
aws dynamodb scan --table-name ChatConnections --region us-east-1

# See stored messages
aws dynamodb scan --table-name ChatMessages --region us-east-1

# See user statuses
aws dynamodb scan --table-name ChatUsers --region us-east-1
```

### 9.3 — Check Lambda logs (if something goes wrong)
```bash
# View recent logs for any function
aws logs tail /aws/lambda/chat-connect    --follow --region us-east-1
aws logs tail /aws/lambda/chat-disconnect --follow --region us-east-1
aws logs tail /aws/lambda/chat-message    --follow --region us-east-1
```
The `--follow` flag streams logs in real-time as you use the app.

---

## PART 10 — Re-deploy after code changes

Every time you edit backend code, re-zip and update:

```bash
cd chat-app/backend

# Re-install and re-zip
npm install
zip -r ../deploy.zip .    # Mac/Linux
# OR on Windows PowerShell:
# Compress-Archive -Path * -DestinationPath ../deploy.zip -Force

# Push updated code to all 3 Lambdas
aws lambda update-function-code --function-name chat-connect    --zip-file fileb://../deploy.zip --region us-east-1
aws lambda update-function-code --function-name chat-disconnect --zip-file fileb://../deploy.zip --region us-east-1
aws lambda update-function-code --function-name chat-message    --zip-file fileb://../deploy.zip --region us-east-1
```

---

## 🔧 Troubleshooting

| Problem | Fix |
|---------|-----|
| `aws: command not found` | Restart terminal after installing AWS CLI |
| Lambda returns 500 error | Check logs: `aws logs tail /aws/lambda/chat-message --follow` |
| WebSocket shows "Reconnecting..." | Check that Lambda env var `WEBSOCKET_ENDPOINT` uses `https://` not `wss://` |
| Messages not delivered | Verify the `userId-index` GSI exists on `ChatConnections` table |
| `AccessDeniedException` in logs | Re-check the Lambda role has DynamoDB + API Gateway policies attached |
| CORS error in browser | API Gateway WebSocket APIs don't use CORS — this is a different issue; check the browser console carefully |

---

## 💰 Cost estimate (Free Tier)

For a development/testing app:
- **DynamoDB**: Free up to 25 GB storage + 25 read/write units
- **Lambda**: Free up to 1 million requests/month
- **API Gateway WebSocket**: Free up to 1 million messages/month
- **Total for testing**: $0.00/month on Free Tier ✅
