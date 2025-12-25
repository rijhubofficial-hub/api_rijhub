(**Auth / Google OAuth**)

- **Overview:**: Server-side endpoint to accept a Google ID token (`idToken` / `id_token`), verify it with Google's OAuth servers, create or link a `User` record, and return your app JWT. Use this when a user registered via Google or wants to sign-in with Google.

- **Env vars:**: Ensure `GOOGLE_CLIENT_ID` is set in your `.env` (the value from your Google Cloud OAuth client).

- **Endpoint:**: `POST /api/auth/oauth/google`
	- **Body (application/json):**
		- `idToken`: string — the Google ID token obtained from the client SDK (required)
	- **Response (200):** `{ success: true, user: { ... }, token: "<JWT>" }`
	- **Errors:** 400 for missing/invalid token, 500 for server errors.

- **How it works (server):**: The server verifies the `idToken` using the Google `OAuth2Client` (the project uses `google-auth-library`). After verification the server reads `payload.email`, `payload.sub` (Google user id), `payload.name`, and `payload.picture`. The server then:
	- Finds an existing user by `googleId` or `email`.
	- If a user exists but lacks `googleId`, the server links the account (sets `googleId` and `provider: 'google'`).
	- If no user exists, the server creates a new `User` with `provider='google'` and `googleId` set.
	- The server issues a JWT (`token`) that the client uses for authenticated requests.

- **Client (web) example:**
	- Use Google Identity Services to get an `id_token`:

```javascript
// After user signs in with Google's client-side library
const idToken = googleUserCredential?.credential; // or response.credential
const res = await fetch('https://your-api.example.com/api/auth/oauth/google', {
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify({ idToken }),
});
const data = await res.json();
// data.token is your app JWT
```

- **Client (Flutter / mobile) example:**
	- Use the platform's Google Sign-In plugin to obtain an `idToken` and POST it to the same endpoint:

```dart
// Pseudocode (Flutter)
final googleUser = await GoogleSignIn().signIn();
final auth = await googleUser.authentication; // contains idToken
final idToken = auth.idToken;
final resp = await http.post(Uri.parse('https://your-api/api/auth/oauth/google'),
	headers: {'Content-Type': 'application/json'},
	body: jsonEncode({'idToken': idToken}),
**Artisan API - Endpoints & Flutter Usage**

This document lists the server API endpoints in this project, required authentication, request payloads, and short Flutter examples (using `http` or `http.MultipartRequest`) so you can integrate from a mobile app.

Base URL: `http://<HOST>:<PORT>` (e.g. `http://localhost:5000`)

**Authentication**

**Contents**


 - `GET /api/bookings/:id/quotes` — list quotes for booking (returns quote objects)
 - `GET /api/bookings/:id/quotes/details` — list quotes with artisan and booking details (populated)
	- Response (200): `{ success: true, data: [ { _id, bookingId, artisanUser: { _id, name, email, profileImage }, artisanProfile: { ...artisan fields... }, items, total, status, createdAt, booking: { _id, customerId, artisanId, service, schedule, price, ... } } ] }`
	- Use this endpoint to display artisans who submitted quotes and the job (booking) details they quoted against.

- `POST /api/auth/register`
	- Accepts JSON (normal users) or multipart (profile image). Use `adminCode` to create an Admin account.
	- Body (JSON): `name`, `email` (required), `password` (required unless using Google), `phone`, `role` (server allows `customer` or `artisan`), `adminCode` (optional — creates Admin when matches env `ADMIN_INVITE_CODE`).
	- Response: `201` with created `user` or created `admin` and `token`.

- `POST /api/auth/login`
	- Body: `{ email: string, password: string }`
	- Response: `{ success: true, user, token }`

Note about Admins:
	- Admins authenticate using the same endpoint `POST /api/auth/login`.
	- If you created an admin via `POST /api/auth/register` with `adminCode`, use the admin's email/password here.
	- Successful admin login returns `{ success: true, admin, token }` where `token` contains `role: 'admin'` in its payload.
	- Example (curl):

```bash
curl -X POST 'http://localhost:5000/api/auth/login' -H 'Content-Type: application/json' -d '{"email":"admin@example.com","password":"secret"}'
```

- `POST /api/auth/guest`
	- Creates a guest user and returns a token.

- `GET /api/auth/verify` — (protected)
	- Verify the Authorization bearer token and return the decoded payload.
	- Header: `Authorization: Bearer <TOKEN>`
	- Response (200): `{ success: true, payload: { id, role, iat, exp, ... } }`
	- Use this endpoint from your frontend to confirm the token is valid and to retrieve the server-verified claims.

- `POST /api/auth/oauth/google`
	- Body: `{ idToken: string }` — server verifies token with Google and issues app JWT.

Flutter example (login)
```dart
import 'dart:convert';
import 'package:http/http.dart' as http;

final res = await http.post(Uri.parse('http://localhost:5000/api/auth/login'),
	headers: {'Content-Type': 'application/json'},
	body: jsonEncode({'email': 'you@example.com', 'password': 'secret'}),
);
final body = jsonDecode(res.body);
final token = body['token'];
// store token securely (flutter_secure_storage)
```

Register (with optional adminCode)
```dart
final resp = await http.post(Uri.parse('http://localhost:5000/api/auth/register'),
	headers: {'Content-Type': 'application/json'},
	body: jsonEncode({
		'name': 'Alice',
		'email': 'alice@example.com',
		'password': 'secret',
		// 'adminCode': 'THE_BOOTSTRAP_CODE' // only when creating an admin
	}),
);
```
`POST /api/jobs` — (protected) create a job
---

**Users**

- `GET /api/users/me` — (protected) returns authenticated user's full record (includes `isVerified`, `kycVerified`, `kycLevel`).
- `GET /api/users` — returns up to 50 users (public by default).
 - `PUT /api/users/me` — (protected) update authenticated user's profile. Accepts `application/json` or `multipart/form-data`.
		- Allowed fields (JSON body or form fields): `name` (string), `email` (string, email), `phone` (string), `password` (string, min 6). To upload a new profile image send a `profileImage` file field in multipart form.
		- If `profileImage` is provided the server uploads it to Cloudinary and stores `{ url, public_id }` in the user's `profileImage` field.
		- Response (200): `{ success: true, data: <updated user> }`.
		- Errors: 400 for invalid input; 401 for missing token; 409 if email already in use; 500 for server errors.
		- Example (JSON):

```
PUT /api/users/me
Authorization: Bearer <TOKEN>
Content-Type: application/json

{ "name": "Alice New", "phone": "+234812345678", "password": "newpass123" }
```

		- Example (multipart upload with profile image) (curl):

```
curl -X PUT 'http://localhost:5000/api/users/me' \
	-H 'Authorization: Bearer <TOKEN>' \
	-F 'name=Alice New' \
	-F 'profileImage=@/path/to/photo.jpg'
```
`GET /api/jobs` — list jobs. By default this endpoint returns only `open` jobs for public listing. It supports the following query parameters:
- `POST /api/users` — create user (public; used by some clients).
- `DELETE /api/users/profile-image` — (protected) deletes authenticated user's profile image.

Flutter example (get my profile)
```dart
final res = await http.get(Uri.parse('http://localhost:5000/api/users/me'),
	headers: {'Authorization': 'Bearer $token'},
);
```

---

**KYC (Know Your Customer)**

- `POST /api/kyc/submit` (protected)
	- Accepted body: `multipart/form-data` with exact text fields and file field names below.
	- Required text fields (step-1): `businessName`, `country`, `state`, `lga`, `IdType`, `serviceCategory`, `yearsExperience`
	- Files (multipart fields): `profileImage`, `IdUploadFront`, `IdUploadBack`
	- The server uses a Cloudinary upload middleware; the Fastify route attaches the upload middleware as a preHandler.
	- Response: `201` with saved KYC document and user kyc flag updates.

- `GET /api/kyc/status` (protected) — returns current user's KYC status.

Flutter example (multipart submission)
```dart
import 'package:http/http.dart' as http;

final uri = Uri.parse('http://localhost:5000/api/kyc/submit');
final req = http.MultipartRequest('POST', uri);
req.headers['Authorization'] = 'Bearer $token';
req.fields['businessName'] = 'Alice Services';
req.fields['country'] = 'Nigeria';
req.fields['state'] = 'Lagos';
req.fields['lga'] = 'Ikeja';
req.fields['IdType'] = 'national_id';
req.fields['serviceCategory'] = 'plumbing';
req.fields['yearsExperience'] = '5';
// attach files
req.files.add(await http.MultipartFile.fromPath('profileImage', '/path/to/profile.jpg'));
req.files.add(await http.MultipartFile.fromPath('IdUploadFront', '/path/to/id-front.jpg'));
req.files.add(await http.MultipartFile.fromPath('IdUploadBack', '/path/to/id-back.jpg'));
final streamed = await req.send();
final resp = await http.Response.fromStream(streamed);
print(resp.statusCode);
print(resp.body);
```

Notes:
- Field names are case-sensitive. Ensure your Flutter form uses these exact keys.
- Files are uploaded to Cloudinary streaming — large files may be rejected if they exceed server multipart limits (check `fastify.register(require('fastify-multipart'))` limits in `src/app.js`).

---

**Jobs**

- `POST /api/jobs` — (protected) create a job
	- PreHandler: `verifyJWT` and `requireRole('client')` (project uses role names; if your users have role `customer`, change to `requireRole('customer')` or update user roles).
	- Body JSON: required `title` (string). Optional: `description`, `trade` (array of strings), `location` (string), `coordinates` (array [lon, lat] or object `{ lat, lon }`), `budget` (number), `schedule` (ISO date string), `experienceLevel` (string — one of `entry`, `mid`, `senior`).
	- `categoryId` (optional): Job category ObjectId (see `/api/job-categories` endpoints). Use this to group jobs under categories.
	- Server will set `clientId` to the authenticated user's id.
	- Response: `201` with created job document.

- `GET /api/jobs` — list open jobs, supports `page`, `limit`, `trade`, `lat`, `lon`, `radiusKm`, `q`.
- `GET /api/jobs/:id` — job details.
- `PUT /api/jobs/:id` — update a job (owner only)
	- PreHandler: `verifyJWT` and `requireRole(['client','customer'])`
	- Notes: owner (the job's `clientId`) can update allowed fields. Admins are not automatically allowed by this route unless your admin token has `client` role.
	- Body (application/json): any of the fields below (all optional for partial updates):
		- `title` (string)
		- `description` (string)
		- `trade` (array of strings)
		- `location` (string)
		- `coordinates` (array [lon, lat] or object `{ lat, lon }`)
		- `budget` (number)
		- `schedule` (ISO date string)
		- `categoryId` (string — 24-char Mongo ObjectId)
		- `experienceLevel` (string — one of `entry`, `mid`, `senior`)
	- Example (curl):

```bash
curl -X PUT 'http://localhost:5000/api/jobs/<JOB_ID>' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <CLIENT_TOKEN>' \
  -d '{"title":"Updated title", "experienceLevel":"senior"}'
```

PowerShell example:

```powershell
$body = @{ title='Updated title'; experienceLevel='senior' } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:5000/api/jobs/<JOB_ID>' -Method Put -Headers @{ Authorization = 'Bearer <CLIENT_TOKEN>' } -Body $body -ContentType 'application/json'
```

	- Response (200): `{ success: true, data: <updated job document> }`
	- Errors:
		- `400` — invalid payload (e.g. invalid `categoryId` or `experienceLevel`)
		- `401` — missing/invalid token
		- `403` — authenticated but not job owner
		- `404` — job not found

- `PATCH /api/jobs/:id` — same as `PUT` above, supports partial updates (owner only)
	- Use `PATCH` when you're only changing a subset of fields; server accepts same body as `PUT`.

- `POST /api/jobs/:id/apply` — (protected, artisans) apply to a job. Body: `{ coverNote, proposedPrice }`.
 - `POST /api/jobs/:id/apply` — (protected, artisans) apply to a job. Body can include quote-like details; applying will create an `Application` and also create/update a `Quote` so the job owner can review and accept a proposal.
	- Body (application/json):
		- `coverNote`: string (optional)
		- `proposedPrice`: number (optional)
		- `items`: array of `{ name: string, qty: integer, cost: number, note?: string }` (optional)
		- `attachments`: array of `{ url: string, public_id: string }` (optional)
	- Response (201): `{ success: true, data: { application: <application>, quote: <quote|null> } }`

	Example (curl):

```bash
curl -X POST 'http://localhost:5000/api/jobs/<JOB_ID>/apply' \
	-H 'Content-Type: application/json' \
	-H 'Authorization: Bearer <ARTISAN_TOKEN>' \
	-d '{ "coverNote": "I can do this next week", "proposedPrice": 12000, "items": [{ "name": "Materials", "cost": 8000, "qty": 1 }], "attachments": [{ "url": "https://res.cloudinary.com/.../file.jpg", "public_id": "jobs/..." }] }'
```

	Sample response (201):

```json
{
	"success": true,
	"data": {
		"application": {
			"_id": "64c0f1a2...",
			"jobId": "694191e1bc60c6c2426174ac",
			"artisanId": "6942b501bec0191b67732f74",
			"coverNote": "I can do this next week",
			"proposedPrice": 12000,
			"items": [{ "name": "Materials", "cost": 8000, "qty": 1 }],
			"attachments": [{ "url": "https://...", "public_id": "jobs/..." }],
			"status": "applied",
			"createdAt": "2025-12-17T14:08:47.000Z"
		},
		"quote": {
			"_id": "64c0f2b3...",
			"jobId": "694191e1bc60c6c2426174ac",
			"artisanId": "6942b501bec0191b67732f74",
			"customerId": "6942c901....",
			"items": [{ "name": "Materials", "cost": 8000, "qty": 1 }],
			"serviceCharge": 0,
			"notes": "I can do this next week",
			"total": 12000,
			"status": "proposed",
			"createdAt": "2025-12-17T14:08:48.000Z"
		}
	}
}

	**Apply vs Quote-only (recommended frontend flows)**

	- **Create both Application + Quote (single call)**: Call `POST /api/jobs/:id/apply` when the artisan wants to both *apply* for the job (create an `Application`) and *propose a price* (create/update a `Quote`) in one request. The server returns both objects in the response so the job owner can see the artisan's application and pricing proposal at the same time.
	  - Use this when you want application metadata (status, createdAt) and a surfaced quote for owner selection.

	- **Quote-only**: Call `POST /api/jobs/:id/quotes` when the artisan only wants to submit a quote (line items, serviceCharge, notes) without creating an `Application` record. This creates a `Quote` document only and it will appear in `GET /api/jobs/:id/quotes` for the owner to review.

	- **Recommended UI patterns**:
	  - If your mobile/web UI has both an "Apply" flow and a detailed "Quote" composer, call `POST /api/jobs/:id/apply` for the simple apply+quote case (one-button flow). If the artisan needs to provide detailed line-items or attachments first, call `POST /api/jobs/:id/quotes` from the dedicated quote UI and optionally call the apply endpoint separately if you still want an `Application` record.
	  - To show all proposals to the job owner, call `GET /api/jobs/:id/quotes` (it returns `artisanUser` and `artisanProfile` for each quote).

	Examples (summary):

	1) Apply + Quote (single call)

	```bash
	curl -X POST 'http://localhost:5000/api/jobs/<JOB_ID>/apply' \
	  -H 'Content-Type: application/json' \
	  -H 'Authorization: Bearer <ARTISAN_TOKEN>' \
	  -d '{ "coverNote": "I can do this next week", "proposedPrice": 12000, "items": [{ "name": "Materials", "cost": 8000, "qty": 1 }] }'
	```

	2) Quote-only (no Application created)

	```bash
	curl -X POST 'http://localhost:5000/api/jobs/<JOB_ID>/quotes' \
	  -H 'Content-Type: application/json' \
	  -H 'Authorization: Bearer <ARTISAN_TOKEN>' \
	  -d '{ "items": [{ "name": "Labor", "cost": 4000, "qty": 1 }], "serviceCharge": 250, "notes": "Can start soon" }'
	```

	Accepting a Job Quote (hire flow)

	- **Overview:** When the job owner selects an artisan's quote and wants to hire them, call the accept endpoint. The server will mark the `Quote` as accepted and initialize a payment for the full `quote.total` (returning the payment init payload to the client). The server will NOT create a `Booking` at this time — the `Booking` is created only after the payment is successfully confirmed by the gateway (webhook). After the gateway confirms payment, the server creates the `Booking`, holds funds in escrow, and when the customer later marks the booking complete the server releases funds to the artisan (wallet or auto-payout) and closes the chat.

	- **Endpoint:** `POST /api/jobs/:id/quotes/:quoteId/accept` — (protected, job owner only)
		- PreHandler: `verifyJWT`, `requireRole(['client','customer'])`
		- Behavior:
			1. Validates the `quoteId` belongs to the `jobId` and that the authenticated user is the job owner.
			2. Marks `Quote.status = 'accepted'`.
			3. Initializes a Paystack transaction for `quote.total` and persists a `Transaction` record referencing the `quoteId` with `status: 'pending'` and the gateway reference.
			4. Returns `{ quote, payment }` where `payment` contains the Paystack init payload the client uses to complete payment. The server will create the `Booking` only after the payment webhook confirms success.

	- **Example (curl):**

	```bash
	curl -X POST 'http://localhost:5000/api/jobs/<JOB_ID>/quotes/<QUOTE_ID>/accept' \
		-H 'Content-Type: application/json' \
		-H 'Authorization: Bearer <OWNER_TOKEN>' \
		-d '{ "email": "owner@example.com" }'
	```

	- **What to expect after accept:**
		- The response includes the Paystack `authorization_url` / `reference` (if Paystack configured). The client should complete the payment with the gateway.
		- The server expects the Paystack webhook to notify the app of payment success. The repo includes a webhook handler at `POST /api/payments/webhook` which validates `x-paystack-signature` and, on success, moves the `Transaction` to `holding`, sets `booking.paymentStatus = 'paid'`, creates/opens a `Chat` for the booking participants, and notifies the artisan.

	- **After payment (escrow) → completion:**
		1. The gateway calls the webhook (or you call the internal confirm endpoint): the server marks funds `holding` and `booking.paymentStatus = 'paid'`.
		2. The customer and artisan can chat (chat created on webhook). The app may expose the chat UI once `booking.paymentStatus === 'paid'`.
		3. When the customer marks the job complete (`POST /api/bookings/:id/complete`):
			 - Server checks for a `Transaction` in `holding`, computes the platform/company fee (configured via `COMPANY_FEE_PCT`), removes that fee from the held amount and pays the artisan the remainder. Payment may be performed via:
				 - Auto-payout (Paystack transfer) when `PAYSTACK_AUTO_PAYOUT=true`, Paystack is configured and the artisan has a recipient code — the server initiates a transfer; OR
				 - Internal wallet credit (the server credits the artisan's `Wallet` record) when auto-payout is disabled or transfer fails.
			 - After paying the artisan the payable amount, the server marks the `Transaction.status` as `paid` and records the `companyFee` and timestamps.
			 - The booking's `status` is set to `closed` and `paymentStatus` is set to `paid`. The booking is also flagged to prompt the customer for a review (`awaitingReview = true`).
			 - The server closes the chat (sets `chat.isClosed = true` when a chat exists for the booking), updates bookkeeping fields (artisan wallet, company wallet, `customerWallet.totalSpent`), and persists any transfer or payout metadata on the `Transaction` document for reconciliation.
			 - Notifications and emails are created and sent to both the artisan and the customer summarizing the job completion and payment (the notifier sends email when `sendEmail: true` and an email address is present). Example messages include a payment confirmation to the artisan and a thank-you/review prompt to the customer.

	- **Testing (simulate webhook for development):**

	```bash
	# Simulate Paystack webhook payload (for testing only). In production use actual gateway webhooks and signature validation.
	curl -X POST 'http://localhost:5000/api/payments/webhook' \
		-H 'Content-Type: application/json' \
		-d '{ "event":"charge.success", "data": { "reference": "tn_testref", "status":"success", "metadata": { "bookingId": "<BOOKING_ID>", "quoteId": "<QUOTE_ID>" } } }'
	```

	Make sure `PAYSTACK_SECRET` (webhook secret) is set when validating real Paystack webhooks.

	**Admin: Reconciliation Endpoint**

	- **Purpose:** Verify and reconcile `Transaction` records created for quotes that are still `pending` (e.g. when a webhook is missed or delayed). The endpoint will call the payment gateway to verify the reference and, if payment succeeded, create the `Booking` (if it doesn't already exist) and attach the `Transaction` to it.
	- **Endpoint:** `POST /api/payments/reconcile/pending-quotes` — (protected, admin)
	  - **Body (optional):** `{ "olderThanMinutes": 5 }` — only reconcile transactions older than this age to avoid races with in-flight webhooks.
	  - **Response:** `{ processed: <n>, results: [ { tx: <txId>, ok: true|false, booking?: <bookingId>, reason?: <text> } ] }`
	  - **Notes:** Use this endpoint from an admin dashboard or a scheduled cron job to ensure no paid transactions are left without bookings.

	**Wallet Payout Details (masked)**

	- **GET /api/wallet/payout-details** — (protected)
	  - **Purpose:** Retrieve the authenticated user's saved payout/bank details. The API returns masked account numbers (only last 4 digits visible) and a boolean `hasRecipient` indicating whether a Paystack recipient code exists for auto-payouts.
	  - **Response (200):** `{ payoutDetails: { name, account_number: '****1234', bank_code, bank_name, currency }, hasRecipient: true|false }`
	  - **Security:** This endpoint is protected and only returns masked account information to avoid exposing sensitive bank data.

	---

	**Ads & Announcements**

	- **Purpose:** Admins can post ads (marquee text, banners, carousel items, and generic ads). Mobile clients can read these endpoints to render in-app announcements and visuals. The marquee endpoint returns a default text when no marquee ad is configured so the mobile app can always display something useful.

	- **Routes:** (base prefix `/api/ads`)

	- `GET /api/ads/marquee` — returns `{ text, active, id? }`. If no marquee is configured the server returns a default text:

	```json
	{ "text": "Welcome to Artisan — Book trusted professionals near you." }
	```

	- `POST /api/ads/marquee` — (admin) create/update marquee. Body: `{ "text": "...", "active": true }`.

	- `GET /api/ads/banner` — list active banner ads (each item contains `image`, `title`, `link`, `order`).
	- `POST /api/ads/banner` — (admin) create banner. Body: `{ "title":"...", "image":"https://...", "link":"https://...", "order": 1 }`.

	- `GET /api/ads/carousel` — list active carousel items.
	- `POST /api/ads/carousel` — (admin) create carousel item. Body: `{ "title":"...", "image":"https://...", "link":"https://...", "order": 1 }`.

	- `GET /api/ads` — list all ads (optional query `?type=marquee|banner|carousel|general`).
	- `POST /api/ads` — (admin) create a generic ad object.

	- `GET /api/announcements/ads/marquee` — same as `/api/ads/marquee` (route also registered under `/api/announcements/ads`).

	- **Example: create marquee (admin)**

	```bash
	curl -X POST 'http://localhost:5000/api/ads/marquee' \
		-H 'Content-Type: application/json' \
		-H 'Authorization: Bearer <ADMIN_TOKEN>' \
		-d '{ "text": "Site maintenance at 2AM UTC. Expect brief downtime.", "active": true }'
	```

	- **Example: get marquee (public)**

	```bash
	curl 'http://localhost:5000/api/ads/marquee'
	```

	Use the marquee endpoint in the mobile app to display announcement text. The default text ensures the app always shows a value even before an admin posts a message.


```
- `GET /api/jobs/:id/applications` — (protected, job owner client) list applications.
- `POST /api/jobs/:id/applications/:appId/accept` — accept an application (creates Booking).
- `DELETE /api/jobs/:id` — close job (owner only).

**Chat (Realtime + REST)**

- **Overview:** The project stores chat threads in the `Chat` model (`src/models/Chat.js`) and supports both REST endpoints and a Socket.IO-based realtime API. Chats are usually tied to a `Booking` (server creates a chat when a booking is created/paid) but threads can also be fetched directly if you have the `threadId` and are a participant.

- **Model:** `Chat` documents include `bookingId`, `participants` (array of `User` ids), `messages` (embedded array with `senderId`, `message`, `timestamp`, `seen`), and `isClosed`.

- **REST Endpoints:**
	- `GET /api/chat/:threadId` — (protected) fetch a chat thread. Requires `Authorization: Bearer <TOKEN>`. Only participants or `admin` may fetch.
		- Response: `{ success: true, data: <chat document> }`
	- `POST /api/chat/:threadId` — (protected) send a message via REST (falls back to same persistence as sockets).
		- Body: `{ text: string }` — the controller now uses the authenticated user as the sender; do not include `senderId` in the body.
		- Response: `201` with the saved message.

	- `GET /api/chat/booking/:bookingId` — (protected) fetch chat by the `bookingId` and include participant `name` and `profileImage` for both artisan and customer.
		- **Authorization:** `Authorization: Bearer <TOKEN>` (must be a participant: the booking's `customerId` or the booked `artisanId`, or an `admin`).
		- **Path params:** `bookingId` — the booking ObjectId.
		- **Behavior:** returns the chat thread tied to the booking and populates `participants` (each with `name`, `role`, and `profileImageUrl`) and `messages` with sender `name` and `senderImageUrl` where available.
		- **Response (200):**
		```json
		{
		  "success": true,
		  "data": {
		    "threadId": "64a1e2f...",
		    "bookingId": "64b2c3d...",
		    "participants": [ { "_id": "64c3d4e...", "name": "John Doe", "role": "artisan", "profileImageUrl": "https://.../john.jpg" }, { "_id": "64b2c3d...", "name": "Alice Customer", "role": "customer", "profileImageUrl": "https://.../alice.jpg" } ],
		    "messages": [ { "_id": "64f0a1b...", "senderId": "64c3d4e...", "senderName": "John Doe", "senderImageUrl": "https://.../john.jpg", "message": "Hello", "timestamp": "2026-01-16T10:00:00.000Z", "seen": false } ],
		    "isClosed": false
		  }
		}
		```
		- **Errors:** `400` invalid id, `401` unauthenticated, `403` forbidden (not a participant), `404` not found.

- **Realtime (Socket.IO)**
	- Server exposes a Socket.IO endpoint attached to the same HTTP server. The client MUST send the app JWT in the handshake authentication. Example handshake (client):

```javascript
// client (browser or Node) example using socket.io-client
import { io } from 'socket.io-client';
const socket = io('https://your-api.example.com', { auth: { token: '<JWT_TOKEN>' } });

socket.on('connect', () => console.log('connected', socket.id));
```

	- Handshake: send `{ auth: { token: '<JWT>' } }` when creating the socket.

	- Events supported (server -> client and client -> server):
		- `join` (client -> server): join a thread room. Payload: `{ threadId }`. Ack: `{ success: true }` or error.
		- `leave` (client -> server): leave a thread room. Payload: `{ threadId }`.
		- `message` (client -> server): send a message. Payload: `{ threadId, text, meta? }`. Server persists the message and emits it to the thread room and each participant's personal room. Ack returns the saved message object.
		- `thread_message` (server -> client): emitted to individual participants when a message is posted (useful if not joined to thread room).
		- `typing` (client -> server): broadcast typing state to other participants. Payload: `{ threadId, typing: true|false }`.
		- `read` (client -> server): mark messages as read. Payload: `{ threadId, messageIds: [ ... ] }`. Server marks `seen: true` for those messages and emits `read` to the thread room.

	- Rooms:
		- Per-thread room: `threadId` — clients exchange `message`, `typing`, and `read` events in this room.
		- Per-user room: each connected socket joins a room named by the `userId` from the JWT. The server emits `thread_message` or `thread_created` to these rooms so offline users (or those not joined to a thread) can still receive notifications.

- **Authorization & Security:**
	- The socket handshake is authenticated with your existing JWT. The server will disconnect sockets with invalid or missing tokens.
	- Server validates that a user is a participant of a thread before allowing `join` or `message` actions.
	- For REST sends, the server uses `request.user.id` as the sender and validates participant membership.

- **Client flow examples:**
	1. Connect with JWT.
	2. When notified of a new `booking` (or after booking payment), fetch or receive `thread_created` which includes `threadId`.
	3. `socket.emit('join', { threadId }, ack => { /* joined */ });` then `socket.emit('message', { threadId, text: 'Hello' }, ack => { /* message saved */ });`

- **Server integration points:**
	- The booking/quote accept flow creates a `Booking` and (after payment) will create a `Chat` for participants and emit a `thread_created`/notification so both parties can join the chat UI.
	- The notifier utility (`src/utils/notifier.js`) will emit notifications over Socket.IO when `fastify.io` exists, so client notifications and chat events can be combined.

- **Notes & recommendations:**
	- Pagination: the current `GET /api/chat/:threadId` returns the whole thread. For production, consider adding paginated message fetching (e.g. `GET /api/chat/:threadId/messages?page=&limit=`) or moving messages to a separate `Message` collection for very active threads.
	- Scaling: when running multiple Node instances, attach a Redis adapter to Socket.IO so `io.to()` works across processes (use `socket.io-redis` or `@socket.io/redis-adapter`).
	- Attachments: upload files via your existing Cloudinary flow and include the returned URL in the `meta` field of a message.

**Central Feed (Dashboard)**

- **Overview:** A single endpoint that aggregates important data across collections for dashboard views. The response is role-aware:
	- `admin` receives global summaries and recent items across Users, Bookings, Jobs, Quotes, and Transactions.
	- `artisan` receives their own recent bookings, quotes, transactions, reviews, and wallet summary (including `totalJobs`).
	- `user` (customer) receives their own recent bookings, quotes and transactions.

- **Endpoint:** `GET /api/admin/central` — (protected)
	- **Authentication:** `Authorization: Bearer <TOKEN>` (JWT required). The endpoint tailors the response based on the `role` claim in the JWT.
	- **Query params:** `limit` (integer, optional) — number of recent items to return (default: `20`).

- **Response (admin):** `{ success: true, data: { summary: { counts: { users, artisans, bookings, transactionsTotal }, topArtisansByJobs: [...] }, recent: { bookings: [...], users: [...], transactions: [...], quotes: [...], jobs: [...] } } }`

- **Response (artisan):** `{ success: true, data: { summary: { ... }, mine: { bookings: [...], quotes: [...], transactions: [...], reviews: [...], wallet: { totalJobs, balance, totalEarned, ... } } } }`

- **Response (user/customer):** `{ success: true, data: { summary: { ... }, mine: { bookings: [...], quotes: [...], transactions: [...] } } }`

- **Notes:**
	- The `wallet` object for artisans exposes `totalJobs` (the number of jobs recorded in the `Wallet` collection), `totalEarned`, and `balance` and is useful for showing artisan performance stats.
	- The `topArtisansByJobs` array is derived from the `Wallet` collection and shows top artisans ordered by `totalJobs` (includes basic user profile and wallet totals).
	- The route is protected by JWT; if you want to restrict admin summaries strictly to admins, add `requireRole('admin')` to the route. Currently the endpoint returns role-specific payloads depending on the token claims.
	- For large teams or dashboards, consider requesting only specific sections with additional query parameters (e.g. `?sections=bookings,transactions`) to reduce payload size.

	**Notifications**

	- **Overview:** The app persists notifications in a `Notification` collection and emits real-time notifications over Socket.IO when available. Many server actions already create notifications (job created, artisan applied, booking created, quote events, payment events). These endpoints let clients list and manage notifications in-app.

	- **Model:** `Notification` documents include `userId`, `type`, `title`, `body`, `data` (mixed), `read` (boolean), and `createdAt`.

	- **Endpoints:** (all protected — require `Authorization: Bearer <TOKEN>`)

		- `GET /api/notifications` — list current user's notifications
			- Query params: `page` (number), `limit` (number), `unread=true` (optional to filter only unread)
			- Response: `{ success: true, data: [ ...notifications ], meta: { page, limit, total } }`

		- `GET /api/notifications/:id` — fetch a single notification (must belong to authenticated user or admin)

		- `POST /api/notifications/mark-read` — mark notifications as read (bulk)
			- Body: `{ ids: ['<notifId1>', '<notifId2>'] }`
			- Response: `{ success: true, modifiedCount: <n> }`

		- `POST /api/notifications/mark-all-read` — mark all notifications for the authenticated user as read

		- `DELETE /api/notifications/:id` — delete a single notification (owner or admin)

	- **Notifications created by server actions (mapping):**
		- Job created: when a user creates a job (`POST /api/jobs`), the server calls `notifyArtisansAboutJob()` which creates notifications for matched artisans and sends optional emails inviting them to apply.
		- Artisan applies to job: when an artisan applies (`POST /api/jobs/:id/apply`), the job owner (client) receives a notification (`type: 'application'`).
		- Chat messages: the chat flow emits realtime `message` events; you may also see notifications created in booking/quote lifecycle (e.g., `thread_created`, `booking` events) — clients should subscribe to Socket.IO `notification` events or poll `GET /api/notifications`.
		- Profile completion / KYC: when a user or artisan completes profile steps or KYC, the server may create notifications (e.g., `kyc` events). The client should call `GET /api/notifications` to surface these messages.
		- Payment history (success/fail): payment webhook and confirm flows create notifications for success, holding, refunds, and failures; both artisans and customers will receive notifications when transactions update.
		- Booking after payment: when payment is confirmed and a booking is created/held, the artisan receives a booking notification (see booking flows in `POST /api/bookings` and webhook handlers).
		- Quotes: when a client sends a quote request or an artisan replies with a quote, respective notifications with `type: 'quote'` are created for the recipient.

	- **Client flow recommendations:**
		- On app startup connect to Socket.IO with the app JWT and subscribe to `notification` events to receive push updates in real-time.
		- On app screens call `GET /api/notifications?page=1&limit=20` to fetch recent notifications and display unread counts (filter `unread=true` to show badges).
		- Mark notifications read when the user opens them by calling `POST /api/notifications/mark-read` with the notification ids or `POST /api/notifications/mark-all-read` when clearing all.


Attachments
- `POST /api/jobs/:id/attachments` — (protected, job client) multipart upload for attachments. Field name for files: `file` (multiple supported). The server either uses previously-run upload middleware results or streams files directly to Cloudinary.

Flutter: create job (JSON)
```dart
final res = await http.post(Uri.parse('http://localhost:5000/api/jobs'),
	headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer $token'},
	body: jsonEncode({
		'title': 'Install kitchen tile',
		'description': 'Details...',
		'trade': ['tiling','flooring'],
		'location': 'Ikeja, Lagos',
		'coordinates': [-3.0, 6.5],
		'budget': 50000,
		'schedule': '2026-01-15T09:00:00.000Z'
	}),
);
```

Attach file example (Flutter multipart)
```dart
final uri = Uri.parse('http://localhost:5000/api/jobs/$jobId/attachments');
final req = http.MultipartRequest('POST', uri)
	..headers['Authorization'] = 'Bearer $token';
req.files.add(await http.MultipartFile.fromPath('file', '/path/to/file.jpg'));
final streamed = await req.send();
final resp = await http.Response.fromStream(streamed);
```

---

**Artisans**

- `GET /api/artisans` — list artisans (supports filters: page, limit, trade, lat, lon, radiusKm, location, q).
- `GET /api/artisans/search` — search artisans (same query params).
- `POST /api/artisans` — (protected) create artisan profile; requires `verifyJWT` and body `trade`, `experience` at minimum.
- `GET /api/artisans/:id` — artisan profile.
 - `PUT /api/artisans/me` — (protected) update authenticated user's artisan profile.
		- PreHandler: `verifyJWT` (user must be authenticated and must have an artisan profile).
		- Body (application/json): allowed fields:
			- `trade`: array of strings
			- `experience`: number
			- `certifications`: array of strings
			- `bio`: string
			- `portfolio`: array of portfolio items ({ title, description, images[], beforeAfter })
			- `serviceArea`: object { address, coordinates: [lon, lat], radius }
			- `pricing`: object { perHour, perJob }
			- `availability`: array of strings
			- `verified`: boolean (only applied when requester's role is `admin`)
		- Response (200): `{ success: true, data: <updated artisan document> }`.
		- Errors: 400 invalid payload, 401 unauthorized, 404 artisan profile not found, 500 server errors.
		- Example (curl):

```
curl -X PUT 'http://localhost:5000/api/artisans/me' \
	-H 'Authorization: Bearer <TOKEN>' \
	-H 'Content-Type: application/json' \
	-d '{ "trade": ["plumber","electrician"], "experience": 5, "bio": "I fix wiring and pipes" }'
```

---

**Job Categories**

- **Overview:** Manage and list job categories used to group jobs (e.g. Plumbing, Electrical). Categories are public for listing, but creation, update and deletion are restricted to admins.

- `GET /api/job-categories` — public
	- Query params: `page` (number), `limit` (number), `q` (search string), `slug` (exact slug)
	- Response (200): `{ success: true, data: [{ _id, name, slug, description, createdAt }], meta: { page, limit, total } }`

- `GET /api/job-categories/:id` — public
	- Params: `id` — category ObjectId
	- Response (200): `{ success: true, data: { _id, name, slug, description, createdAt } }`
	- Errors: `404` if not found, `400` for invalid id format

- `POST /api/job-categories` — (protected, admin only)
	- PreHandler: `verifyJWT`, `requireRole('admin')`
	- Headers: `Authorization: Bearer <TOKEN>`
	- Body (application/json):
		- `name` (string, required) — display name for category
		- `slug` (string, optional) — URL-safe slug; server will generate from `name` if omitted
		- `description` (string, optional)
	- Example request (curl):

```bash
curl -X POST 'http://localhost:5000/api/job-categories' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <ADMIN_TOKEN>' \
  -d '{"name":"Plumbing","slug":"plumbing","description":"Pipe and waterworks"}'
```

PowerShell (`Invoke-RestMethod`) example:

```powershell
$body = @{ name='Plumbing'; slug='plumbing'; description='Pipe and waterworks' } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:5000/api/job-categories' -Method Post -Headers @{ Authorization = 'Bearer <ADMIN_TOKEN>' } -Body $body -ContentType 'application/json'
```

	- Successful response (201):

```json
{ "success": true, "data": { "_id": "64a1e2f...", "name": "Plumbing", "slug": "plumbing", "description": "Pipe and waterworks", "createdAt": "2025-12-16T10:00:00.000Z" } }
```

	- Errors:
		- `400` — missing `name` or invalid body
		- `401` — missing/invalid token
		- `403` — authenticated but not admin
		- `409` — duplicate name/slug (if your DB enforces uniqueness)

- `PUT /api/job-categories/:id` — (protected, admin only)
	- Body: same fields as POST (all optional, but `name` must be non-empty if provided)
	- Response (200): `{ success: true, data: <updated category> }`
	- Example request (curl):

```bash
curl -X PUT 'http://localhost:5000/api/job-categories/64a1e2f...' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <ADMIN_TOKEN>' \
  -d '{"name":"Plumbing & Drainage","description":"Updated description"}'
```

PowerShell example:

```powershell
$body = @{ name='Plumbing & Drainage'; description='Updated description' } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:5000/api/job-categories/64a1e2f...' -Method Put -Headers @{ Authorization = 'Bearer <ADMIN_TOKEN>' } -Body $body -ContentType 'application/json'
```

Successful response (200):

```json
{ "success": true, "data": { "_id": "64a1e2f...", "name": "Plumbing & Drainage", "slug": "plumbing-drainage", "description": "Updated description", "createdAt": "2025-12-16T10:00:00.000Z" } }
```

- `DELETE /api/job-categories/:id` — (protected, admin only)
	- Response (200): `{ success: true, message: 'Category deleted' }` or `404` if not found
	- Example request (curl):

```bash
curl -X DELETE 'http://localhost:5000/api/job-categories/64a1e2f...' \
  -H 'Authorization: Bearer <ADMIN_TOKEN>'
```

PowerShell example:

```powershell
Invoke-RestMethod -Uri 'http://localhost:5000/api/job-categories/64a1e2f...' -Method Delete -Headers @{ Authorization = 'Bearer <ADMIN_TOKEN>' }
```

	- Successful response (200):

```json
{ "success": true, "message": "Category removed" }
```

Notes & validation rules:

- `name` is required on create and should be a readable title. If `slug` is not provided the server will generate a kebab-case slug from `name`.
- `slug` should be URL-safe (lowercase, hyphens). The server will attempt to normalize it; however providing a precomputed slug is recommended for deterministic clients.
- `categoryId` used in jobs (see `POST /api/jobs`) expects a 24-character MongoDB ObjectId string and the server validates the referenced category exists; invalid or non-existing ids will produce a `400` or `404` respectively.
- Example: creating a job with `categoryId` (job create uses the same `Authorization` header for clients):

```bash
curl -X POST 'http://localhost:5000/api/jobs' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <CLIENT_TOKEN>' \
  -d '{"title":"Fix kitchen sink","description":"Leaking pipe","categoryId":"64a1e2f..."}'
```

---

**Bookings & Quotes**

- `GET /api/bookings` — (protected) list bookings for authenticated user. Supports `page`, `limit`, `status`.
 - `GET /api/bookings` — (protected) list bookings for authenticated user. Supports `page`, `limit`, `status`.
 - `GET /api/bookings/customer/:customerId` — (protected) get all bookings for a specific customer and include artisan user details and artisan profile (if available). Use this endpoint when a customer wants a history of their bookings together with artisan information.

- `GET /api/bookings/artisan/:artisanId` — (protected) get all bookings assigned to a specific artisan and include the customer user details.
	- **Authorization:** `Authorization: Bearer <TOKEN>` (must be the same `artisanId` or an admin token). The route validates that the requesting user is either the artisan referenced by `:artisanId` or has the `admin` role.
	- **Path params:**
		- `artisanId` (string) — MongoDB ObjectId of the artisan whose bookings you want to fetch.
	- **Query params:**
		- `page` (number, optional) — page number for pagination (default: 1)
		- `limit` (number, optional) — items per page (default: 20)
		- `status` (string, optional) — filter bookings by status (e.g. `pending`, `paid`, `completed`, `cancelled`)
	- **Response (200):**
		```json
		{
			"success": true,
			"data": [
				{
					"booking": { "_id": "64a1e2f...", "customerId": "64b2c3d...", "artisanId": "64c3d4e...", "service": "Fix sink", "schedule": "...", "price": 50000, "status": "pending", "paymentStatus": "paid" },
					"customerUser": { "_id": "64b2c3d...", "name": "Alice", "email": "alice@example.com", "profileImage": { "url": "https://..." } }
				}
			]
		}
		```

	- **Authorization:** `Authorization: Bearer <TOKEN>` (must be the same `customerId` or an admin token). The route validates that the requesting user is either the customer referenced by `:customerId` or has the `admin` role.
	- **Path params:**
		- `customerId` (string) — MongoDB ObjectId of the customer whose bookings you want to fetch. The controller will reject the request with `403` if you are not authorized to view another customer's bookings.
	- **Query params:**
		- `page` (number, optional) — page number for pagination (default: 1)
		- `limit` (number, optional) — items per page (default: 20)
		- `status` (string, optional) — filter bookings by status (e.g. `pending`, `paid`, `completed`, `cancelled`)

	- **Behavior / population details:**
		- The endpoint returns an array of booking records. For each booking the server populates two additional objects:
			1. `artisanUser`: The `User` document for the booking's `artisanId` (populated fields: `_id`, `name`, `email`, `phone`, `profileImage`).
			2. `artisanProfile`: The `Artisan` profile document associated with that user (if available). This comes from the `Artisan` collection and may include fields such as `businessName`, `trade`, `experience`, `rating`, `location`, `profileImage`, and other artisan-specific metadata. If the artisan profile doesn't exist, `artisanProfile` will be `null`.
		- Implementation note: the server uses Mongoose `populate` to fetch the `artisanUser` and performs a lookup for the corresponding `Artisan` profile by user id. This provides a compact joined view so clients can render booking + artisan details without additional requests.

	- **Response (200):**
		```json
		{
			"success": true,
			"data": [
				{
					"booking": {
						"_id": "64a1e2f...",
						"customerId": "64b2c3d...",
						"artisanId": "64c3d4e...",
						"service": "Fix kitchen sink",
						"schedule": "2026-01-15T09:00:00.000Z",
						"price": 50000,
						"status": "completed",
						"paymentStatus": "paid",
						"createdAt": "2026-01-16T10:00:00.000Z"
					},
					"artisanUser": {
						"_id": "64c3d4e...",
						"name": "John Doe",
						"email": "john@example.com",
						"phone": "+2348012345678",
						"profileImage": "https://res.cloudinary.com/.../john.jpg"
					},
					"artisanProfile": {
						"_id": "64d5e6f...",
						"userId": "64c3d4e...",
						"businessName": "John Plumbing",
						"trade": ["plumbing"],
						"experience": 5,
						"rating": 4.8,
						"location": "Lagos",
						"profileImage": "https://res.cloudinary.com/.../art_profile.jpg"
					}
				}
			],
			"meta": { "page": 1, "limit": 20, "total": 42 }
		}
		```

	- **Errors:**
		- `400` — invalid `customerId` format
		- `401` — missing/invalid token
		- `403` — authenticated but not allowed to view the requested customer's bookings
		- `404` — no bookings found (or optional: empty `data` array is returned)

	- **Examples:**
		- Curl:

		```bash
		curl -H "Authorization: Bearer <TOKEN>" "http://localhost:5000/api/bookings/customer/64b2c3d...?page=1&limit=10"
		```

		- PowerShell:

		```powershell
		Invoke-RestMethod -Uri 'http://localhost:5000/api/bookings/customer/64b2c3d...?page=1&limit=10' -Headers @{ Authorization = 'Bearer <TOKEN>' }
		```

		- Flutter (simple example using `http`):

		```dart
		final res = await http.get(
			Uri.parse('http://localhost:5000/api/bookings/customer/$customerId?page=1&limit=10'),
			headers: { 'Authorization': 'Bearer $token' },
		);
		final body = jsonDecode(res.body);
		final list = body['data']; // each item contains booking, artisanUser, artisanProfile
		```

	- **Performance & notes:**
		- Population is convenient but can be heavier than returning only booking ids. If you expect very large result sets, prefer paginating tightly (`limit`) or create a dedicated aggregation endpoint that returns only the fields required by your UI.
		- If you need additional artisan fields included, the server can be extended to populate more fields from `User` or `Artisan` — open a request if you want more fields by default.
- `POST /api/bookings` — create a booking (`artisanId`, `schedule` required), protected.
- `GET /api/bookings/:id` — booking details.
- `DELETE /api/bookings/:id` — cancel booking.
- `POST /api/bookings/:id/complete` — mark complete.
- `POST /api/bookings/hire` — create a booking and initialize process (protected): body requires `artisanId`, `schedule`, `price`, `email`.

Quotes
- `POST /api/bookings/:id/requirements` — (protected, client) post requirement message for a booking.
- `POST /api/bookings/:id/quotes` — (protected, artisan) create a quote; body `items` array required.
- `GET /api/bookings/:id/quotes` — list quotes.
- `POST /api/bookings/:id/quotes/:quoteId/accept` — accept quote.
- `POST /api/bookings/:id/pay-with-quote` — initialize payment for accepted quote (protected).

Payment Webhook / Confirm Payment

- **Purpose:** When a customer accepts a quote the client initializes a payment with the gateway. The server must verify the gateway callback/webhook and then mark the internal `Transaction` as held (escrow) and update the `Booking` `paymentStatus` to `paid`. The project exposes an internal endpoint to mark a booking transaction as held:

	- `POST /api/bookings/:id/confirm-payment` — (protected)
		- Behavior: finds the latest pending `Transaction` for the booking, sets `status = 'holding'`, sets `booking.paymentStatus = 'paid'`, and notifies the artisan that payment is held in escrow. This endpoint is intended to be called by a server-side webhook handler after verifying the payment gateway notification.

- **Security note:** Do NOT expose this endpoint publicly. Use a gateway webhook handler that validates the gateway signature (or use your own server secret) and call this internal endpoint from your trusted server process (or call the internal confirm logic directly).

- **Paystack webhook verification (example, Node / Fastify):** verify the `x-paystack-signature` header using your webhook secret and call the internal confirm logic once verified.

```javascript
// Minimal Fastify webhook example (register raw body parser so you can compute HMAC)
import crypto from 'crypto';

fastify.post('/webhooks/paystack', { bodyLimit: 1048576 }, async (request, reply) => {
	const signature = request.headers['x-paystack-signature'];
	const secret = process.env.PAYSTACK_WEBHOOK_SECRET; // set this to your webhook secret in env
	const payload = request.rawBody || JSON.stringify(request.body);
	const expected = crypto.createHmac('sha512', secret).update(payload).digest('hex');
	if (!signature || signature !== expected) {
		return reply.code(400).send({ success: false, message: 'Invalid signature' });
	}

	const event = request.body?.event || request.body?.data?.event;
	const data = request.body?.data || request.body;

	// Example: on successful transaction, find bookingId in metadata and call confirm endpoint
	if (data && (data.status === 'success' || data.event === 'charge.success' || data.event === 'transaction.success')) {
		const bookingId = data.metadata?.bookingId || data.metadata?.referenceBookingId;
		if (bookingId) {
			// Call internal confirm endpoint (server-to-server call using a trusted token)
			// Option A: Call HTTP internal endpoint (recommended when webhook runs on separate process):
			// await fetch(`https://your-api.example.com/api/bookings/${bookingId}/confirm-payment`, { method: 'POST', headers: { Authorization: `Bearer ${process.env.INTERNAL_API_TOKEN}` } });

			// Option B: Import and call application logic directly (if webhook runs inside same codebase):
			const { confirmPayment } = await import('./src/controllers/bookingController.js');
			// Build a synthetic request object to reuse internal handler or refactor confirm logic into a service
			await confirmPayment({ params: { id: bookingId }, server: fastify, user: { id: process.env.SYSTEM_USER_ID } }, reply);
		}
	}

	return reply.send({ success: true });
});
```

- **Sample Paystack webhook payload (trimmed):**

```json
{
	"event": "charge.success",
	"data": {
		"reference": "tn_1AbCdeFGH",
		"status": "success",
		"amount": 25000,
		"metadata": { "bookingId": "64a1e2f...", "quoteId": "64b2f3a..." }
	}
}
```

- **How to call internal confirm endpoint manually (admin/server):**

```bash
curl -X POST 'http://localhost:5000/api/bookings/<BOOKING_ID>/confirm-payment' \
	-H 'Authorization: Bearer <ADMIN_OR_INTERNAL_TOKEN>'
```

PowerShell example:

```powershell
Invoke-RestMethod -Uri 'http://localhost:5000/api/bookings/<BOOKING_ID>/confirm-payment' -Method Post -Headers @{ Authorization = 'Bearer <ADMIN_OR_INTERNAL_TOKEN>' }
```

- **Implementation notes:**
	- The codebase currently creates a `Transaction` with status `pending` when initializing payment and `confirm-payment` moves that `Transaction` to `holding`. The `complete` flow then releases funds from `holding` to `released` and credits the artisan (or attempts auto-payout).
	- By default the quote flow initializes payment for the quote `serviceCharge`. If you want to hold the full quote `total` (items + serviceCharge), change the amount used when initializing the transaction.
	- For reliability, prefer using a webhook endpoint that verifies gateway signatures and then calls internal confirm logic using a server-to-server call or by invoking internal service code directly.


Job Quotes
- `POST /api/jobs/:id/quotes` — (protected, artisan) create a quote for a Job (not a Booking).
	- Body (application/json):
		- `items` (array, optional) — list of `{ name: string, cost: number, qty: integer }`
		- `serviceCharge` (number, optional)
		- `notes` (string, optional)
	- PreHandler: `verifyJWT`, `requireRole('artisan')`
	- Response (201): `{ success: true, data: <quote> }`
	- Errors: `400` invalid body, `401` unauthorized, `404` job not found, `409` duplicate active quote

	Example (curl):

```bash
curl -X POST 'http://localhost:5000/api/jobs/<JOB_ID>/quotes' \
	-H 'Content-Type: application/json' \
	-H 'Authorization: Bearer <ARTISAN_TOKEN>' \
	-d '{"items":[{"name":"Material","cost":1000,"qty":1}],"serviceCharge":250,"notes":"I can start tomorrow"}'
```

	PowerShell example:

```powershell
$body = @{ items = @( @{ name='Material'; cost=1000; qty=1 } ); serviceCharge = 250; notes = 'I can start tomorrow' } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:5000/api/jobs/<JOB_ID>/quotes' -Method Post -Headers @{ Authorization = 'Bearer <ARTISAN_TOKEN>' } -Body $body -ContentType 'application/json'
```

- `GET /api/jobs/:id/quotes` — (protected) list quotes for a Job; returns quotes with artisan user minimal fields and the job data attached.
	- Example (curl):

```bash
curl -H 'Authorization: Bearer <TOKEN>' 'http://localhost:5000/api/jobs/<JOB_ID>/quotes'
```

---

**Payments**

- `POST /api/payments` — (protected) create a payment record (body `amount`, `currency` required).
- `POST /api/payments/verify` — verify a payment (protected).
- `POST /api/payments/webhook` — public webhook endpoint used by the payment gateway.
- `POST /api/payments/initialize` — (protected) helper to initialize Paystack transaction server-side.

**Wallet**

- `GET /api/wallet` — (protected) returns authenticated user's wallet.
- `POST /api/wallet/credit` — (protected) credit wallet (body: `amount`).
- `POST /api/wallet/debit` — (protected) debit wallet (body: `amount`).

- `POST /api/wallet/payout-details` — (protected) save artisan payout/bank details for payouts.
		- Body (application/json):
			- `name` (string, required) — account holder name
			- `account_number` (string, required)
			- `bank_code` (string, required) — numeric or bank code per your country (e.g. `058` for GTBank NG)
			- `bank_name` (string, optional)
			- `currency` (string, optional, default: `NGN`)
		- Response (200): `{ success: true, data: <wallet> }` where `wallet.payoutDetails` contains the saved fields.
		- Example (curl):

		```bash
		curl -X POST 'http://localhost:5000/api/wallet/payout-details' \
			-H 'Content-Type: application/json' \
			-H 'Authorization: Bearer <TOKEN>' \
			-d '{ "name": "Jane Artisan", "account_number": "0123456789", "bank_code": "058", "bank_name": "GTBank", "currency": "NGN" }'
		```

		- Notes:
			- The server persists these details on the authenticated user's `Wallet` (`payoutDetails`). These fields are used by the server to create a Paystack transfer recipient when the platform attempts an auto-payout.
			- When a payout is processed (on job completion), if a `wallet.paystackRecipientCode` is present the server will use it for Paystack transfers. If no recipient code exists but `wallet.payoutDetails` are available, the server will attempt to create a Paystack recipient (`/transferrecipient`) automatically, persist the returned `recipient_code` to `wallet.paystackRecipientCode` (and `Artisan.paystackRecipientCode`) and then perform the transfer.
			- Paystack configuration required: set `PAYSTACK_SECRET_KEY`. To enable automatic transfers set `PAYSTACK_AUTO_PAYOUT=true`.
			- Sensitive bank/account data is stored in your database; consider encrypting these fields at rest and do not expose full account numbers in public API responses.

---

**Reviews**

- `GET /api/reviews` — list reviews (query `artisanId`, `page`, `limit`).
- `POST /api/reviews` — (protected) create review (body: `targetId`, `rating` required).
- `GET /api/reviews/:id` — view a review.

Details: create a rating/review for an artisan

- `POST /api/reviews` — submit a rating for an artisan (protected)
	- PreHandler: `verifyJWT` (must be authenticated)
	- Body (application/json):
		- `targetId` (string, required) — the `User._id` of the artisan being rated
		- `rating` (number, required) — 1 through 5
		- `comment` (string, optional)
		- `bookingId` (string, optional) — optional booking id to mark booking as reviewed
	- Server behavior:
		- Creates a `Review` document with `{ customerId, artisanId, rating, comment }` where `customerId` is the authenticated user id.
		- If `bookingId` is provided, marks the booking as reviewed.
		- Updates the artisan aggregate (`Artisan.rating` and `Artisan.reviewsCount`) using a running average.

	- Example request (curl):

```bash
curl -X POST 'http://localhost:5000/api/reviews' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <TOKEN>' \
  -d '{"targetId":"64a1e2f...","rating":5,"comment":"Fast and professional"}'
```

	- Example PowerShell:

```powershell
$body = @{ targetId='64a1e2f...'; rating=5; comment='Fast and professional' } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://localhost:5000/api/reviews' -Method Post -Headers @{ Authorization = 'Bearer <TOKEN>' } -Body $body -ContentType 'application/json'
```

	- Success response (201):

```json
{ "success": true, "data": { "_id": "64a9...", "customerId": "...,", "artisanId": "64a1e2f...", "rating": 5, "comment": "Fast and professional", "createdAt": "2025-12-16T11:00:00.000Z" } }
```

	- Errors:
		- `400` — missing/invalid fields (e.g. rating out of range)
		- `401` — not authenticated
		- `404` — referenced booking/target not found (rare)


---

**Chat**

- `GET /api/chat/:threadId` — (protected) fetch a chat thread.
- `POST /api/chat/:threadId` — (protected) send a message (body: `{ text }`).

---

**Locations**

- `GET /api/locations/nigeria/states` — returns list of Nigerian states.
- `GET /api/locations/nigeria/lgas?state=<stateName>` — returns LGAs for given state (query param `state` required).

Flutter example (get states)
```dart
final res = await http.get(Uri.parse('http://localhost:5000/api/locations/nigeria/states'));
final states = jsonDecode(res.body)['data'];
```

---

**Admin**

- `POST /api/admin/create` — (protected) create a new admin. Requires `verifyJWT` and `requireRole('admin')` preHandler. Body: `name`, `email`, `password`, optional `permissions`.
- `GET /api/admin/overview` — (protected) admin dashboard overview.
- `GET /api/admin/users` — (protected) list users (admin view).
- `PUT /api/admin/users/:id/role` — change user role (protected).

- `GET /api/admin/jobs` — (protected, admin only) list jobs across all users. Query params:
	- `page` (number, default 1)
	- `limit` (number, default 50)
	- `status` (string) — filter by job status (`open`, `filled`, `closed`)
	- `clientId` (string) — filter jobs by specific user id
	- `groupBy=user` — return aggregation grouped by `clientId` with counts and last created date

	- **Example: list first 50 jobs**

	```bash
	curl -H 'Authorization: Bearer <ADMIN_TOKEN>' 'http://localhost:5000/api/admin/jobs?page=1&limit=50'
	```

	- **Example: aggregate job counts per user**

	```bash
	curl -H 'Authorization: Bearer <ADMIN_TOKEN>' 'http://localhost:5000/api/admin/jobs?groupBy=user'
	```

Bootstrapping the first admin
- Option A: Use `POST /api/auth/register` with body `{ name, email, password, adminCode }`, where `adminCode` equals the server env var `ADMIN_INVITE_CODE` (or `ADMIN_CODE`). This creates an `Admin` document and returns a token.
- Option B: If you already have an admin JWT, call `POST /api/admin/create`.

---

**Quick debugging & tips**

- If requests return 401/403, confirm the token is present in `Authorization` header and not expired.
- If you see `409 User already exists` on registration, inspect the `users` and `admins` collections for that email — a check script was added at `scripts/checkUser.js`.
- KYC field names and file fields are case-sensitive. Use the exact keys shown above.
- Role names in routes may use `client` vs `customer`. Verify your `User.role` values (in `src/models/User.js`) and adjust `requireRole(...)` usage in routes if needed.
 
---

**Server-side validation**

- Fastify uses JSON Schema (Ajv) for request validation. Routes often attach a `schema` option: e.g. `fastify.post('/jobs', { schema: createSchema }, handler)` where `createSchema` describes `body`, `params`, and/or `querystring`.

- Example route-level schema (jobs create):

```js
const createSchema = {
	body: {
		type: 'object',
		required: ['title'],
		properties: {
			title: { type: 'string' },
			description: { type: 'string' },
			trade: { type: 'array', items: { type: 'string' } },
			location: { type: 'string' },
			coordinates: { type: 'array', items: { type: 'number' } },
			budget: { type: 'number' },
			schedule: { type: 'string', format: 'date-time' },
		},
	},
};

fastify.post('/jobs', { preHandler: [verifyJWT, requireRole(['client','customer'])], schema: createSchema }, createJob);
```

- Fastify will automatically validate incoming requests against the schema and return a 400 response when validation fails. The default error looks like `{ statusCode: 400, error: 'Bad Request', message: 'body must be object' }` or more specific Ajv messages. You can customize validation error handling using a global error handler or by setting a custom validator/compiler.

- Manual validation inside controllers (useful for multipart endpoints):

```js
import Ajv from 'ajv';
const ajv = new Ajv();
const schema = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] };
const validate = ajv.compile(schema);

export async function submitKyc(request, reply) {
	// parse multipart fields into `request.body` using middleware
	const payload = request.body || {};
	if (!validate(payload)) {
		return reply.code(400).send({ message: 'Validation failed', errors: validate.errors });
	}
	// continue processing (uploads, DB save...)
}
```

- Important: endpoints that accept `multipart/form-data` cannot use Fastify's JSON `body` schema (Fastify will reject multipart payloads as "body must be object"). For these endpoints:
	- Do not attach a `body` schema on the route. Instead parse parts with your multipart middleware and validate the assembled `request.body` inside the controller (use Ajv or Joi).
	- Example: `POST /api/kyc/submit` uses a preHandler that streams files to Cloudinary and sets `request.body` — then the controller runs Ajv against required text fields.

- Tips for clear validation errors and stable clients:
	- Keep route schemas small and explicit. Use `additionalProperties: false` for stricter checks where appropriate.
	- Use `format: 'date-time'` for ISO timestamps; Ajv can be configured with format validators.
	- For nested objects (coordinates), allow either array or object in schema and normalize in controller.
	- Return a concise error payload for clients, e.g. `{ message: 'Validation failed', errors: [{ path: '/body/title', message: 'should be string' }] }`.

- Flutter client guidance:
	- Match the request body shape to the server schema exactly (field names and types).
	- Use client-side validation for UX (required fields, simple type checks) but always expect server-side validation errors and show them to the user.
	- When uploading multipart (KYC, attachments), submit text fields with the exact keys the server expects (case-sensitive) and then attach files.

---

---

**Useful curl examples**

Login
```bash
curl -X POST 'http://localhost:5000/api/auth/login' -H 'Content-Type: application/json' -d '{"email":"admin@example.com","password":"secret"}'
```
Create job (authenticated)
```bash
curl -X POST 'http://localhost:5000/api/jobs' -H 'Content-Type: application/json' -H 'Authorization: Bearer <TOKEN>' -d '{"title":"Install tile","description":"..."}'
```
KYC multipart (using curl)
```bash
curl -X POST 'http://localhost:5000/api/kyc/submit' -H 'Authorization: Bearer <TOKEN>' \
	-F 'businessName=Alice Services' \
	-F 'country=Nigeria' \
	-F 'state=Lagos' \
	-F 'lga=Ikeja' \
	-F 'IdType=national_id' \
	-F 'serviceCategory=plumbing' \
	-F 'yearsExperience=5' \
	-F 'profileImage=@/path/to/profile.jpg' \
	-F 'IdUploadFront=@/path/to/id-front.jpg' \
	-F 'IdUploadBack=@/path/to/id-back.jpg'
```

---

If you'd like, I can:
- Add a small Flutter service class with methods for auth, KYC upload, create job, upload attachment, and apply to job.
- Patch `jobRoutes.js` to require `customer` instead of `client` (if your users use `customer`).
- Restrict `GET /api/users` and `GET /api/users/:id` to admin-only if you prefer stricter privacy by default.

Tell me which follow-up you'd like and I will implement it.

