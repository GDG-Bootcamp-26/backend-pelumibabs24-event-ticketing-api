# Event Ticketing API

| Project detail | Information |
|---|---|
| **Project name** | Event Ticketing API |
| **Author** | Babashola Oluwapelumi Kolade |
| **GitHub username** | [@PelumiBabs24](https://github.com/PelumiBabs24) |
| **Track** | Backend Development Track — GDG Lagos State University |
| **Status** | In Progress |

## Overview

Event Ticketing API is a RESTful backend for publishing events and managing ticket sales. It provides attendee authentication, organiser-controlled event publishing, ticket inventory, bookings, waitlists, event-scoped check-in staff, and signed digital ticket tokens. MongoDB stores the application data through Mongoose.

## Problem statement

Event organisers need a central way to publish event information, make ticket availability visible, manage attendee bookings, and verify tickets at the entrance. Manual lists and disconnected booking records make it harder to track capacity and prevent a ticket from being used more than once.

## Objectives

- Provide a documented REST API for event and ticket management.
- Store users, events, ticket tiers, bookings, waitlist entries, and staff assignments in MongoDB.
- Restrict organiser actions and attendee data to authenticated, authorised users.
- Protect ticket capacity against concurrent booking requests.
- Issue signed ticket tokens and enforce one-time check-in.

## Features

- Attendee registration and login using hashed passwords and signed bearer tokens.
- One-time organiser provisioning; public registration cannot create organiser accounts.
- Organiser event creation, ticket-tier management, publishing, and unpublishing.
- Public event search by text, city, date range, and maximum ticket price, with pagination and sorting.
- Ticket bookings and cancellations use MongoDB transactions with an atomic ticket-capacity update.
- Optional attendee-scoped `Idempotency-Key` values replay the original booking response and prevent duplicate inventory consumption.
- Attendee booking history and cancellation, with inventory released after cancellation.
- Waitlist join, view, and leave actions for sold-out ticket tiers; organisers can view the queue.
- Signed ticket tokens and single-use check-in for the event organiser or staff assigned to that event.
- Rate limits on authentication, booking, and check-in requests.
- OpenAPI documentation served through Swagger UI.

**Scope note:** This version records a booking as confirmed when the booking request succeeds. It does not charge a payment method or integrate a payment provider. Waitlist entries are queued for organiser review; automatic waitlist offers and expiry are not implemented. Event editing is also not implemented.

## Technologies

- **Runtime:** Node.js 22.13 or later
- **Backend:** Express 5
- **Database / ODM:** MongoDB and Mongoose
- **Authentication:** bcryptjs and JSON Web Tokens
- **Security:** Helmet, CORS configuration, and express-rate-limit
- **API documentation:** OpenAPI 3.0 and Swagger UI
- **Testing:** Node.js test runner and Supertest
- **Version control:** Git and GitHub

## Project structure

```text
.
├── .github/workflows/ci.yml
├── docs/openapi.json
├── scripts/provisionOrganizer.js
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/             # Environment and MongoDB connection
│   ├── controllers/        # HTTP request handlers
│   ├── middleware/         # Authentication, rate limits, errors
│   ├── models/             # Mongoose schemas and indexes
│   ├── routes/             # REST route definitions
│   └── utils/              # Validation, tokens, shared errors
├── tests/
├── .env.example
├── .gitignore
└── package.json
```

## Setup and installation

### Prerequisites

- Node.js 22.13 or later and npm.
- A MongoDB replica set. MongoDB Atlas clusters support transactions; a standalone local `mongod` does not.
- Git.

### Clone and install

```bash
git clone https://github.com/GDG-Bootcamp-26/backend-pelumibabs24-event-ticketing-api.git
cd backend-pelumibabs24-event-ticketing-api
npm install
```

### Configure environment variables

Copy `.env.example` to `.env` and set values for your environment. Generate two different random secrets, each at least 32 characters long, for `AUTH_SECRET` and `TICKET_TOKEN_SECRET`.

| Variable | Description |
|---|---|
| `PORT` | Port used by Express. Defaults to `3000`. |
| `NODE_ENV` | Runtime environment, such as `development` or `production`. |
| `MONGODB_URI` | MongoDB connection string. |
| `AUTH_SECRET` | Secret used to sign access tokens. |
| `TICKET_TOKEN_SECRET` | Separate secret used to sign ticket tokens. |
| `AUTH_TOKEN_EXPIRES_IN` | Access-token lifetime. Defaults to `2h`. |
| `TICKET_TOKEN_EXPIRES_IN` | Ticket-token lifetime. Defaults to `30d`. |
| `CORS_ORIGIN` | Allowed frontend origin, or comma-separated origins. Defaults to `*` for development. |

Never commit `.env` or real credentials to GitHub.

### Start the API

```bash
npm run dev
```

The server starts at `http://localhost:3000` by default. Check `GET /health` to confirm the process is responding.

### Provision the organiser account

Public sign-up intentionally creates attendee accounts only. Provision the first organiser once, using shell environment variables rather than placing the password in a tracked file.

Linux / macOS:

```bash
export ORGANIZER_NAME="Event Organiser"
export ORGANIZER_EMAIL="organiser@example.com"
read -s ORGANIZER_PASSWORD
export ORGANIZER_PASSWORD
npm run provision:organizer
unset ORGANIZER_PASSWORD
```

PowerShell:

```powershell
$env:ORGANIZER_NAME = "Event Organiser"
$env:ORGANIZER_EMAIL = "organiser@example.com"
$secure = Read-Host "Organiser password" -AsSecureString
$env:ORGANIZER_PASSWORD = [System.Net.NetworkCredential]::new("", $secure).Password
npm run provision:organizer
Remove-Item Env:ORGANIZER_PASSWORD
```

The script refuses to create a second organiser. The application also has a database-level partial unique index for the organiser role.

## API documentation

Interactive documentation is available at:

- Swagger UI: `http://localhost:3000/api-docs`
- OpenAPI JSON: `http://localhost:3000/api-docs.json`

Protected endpoints use `Authorization: Bearer <access_token>`. Public registration, login, event discovery, and published event details do not require a token.

### Endpoint reference

| Method | Endpoint | Description | Access |
|---|---|---|---|
| `POST` | `/api/auth/register` | Register an attendee | Public |
| `POST` | `/api/auth/login` | Log in and receive an access token | Public |
| `GET` | `/api/auth/me` | Get current account | Authenticated |
| `GET` | `/api/events` | Search published events | Public |
| `GET` | `/api/events/:eventId` | Get event and ticket tiers | Public for published events; owner can view drafts |
| `POST` | `/api/events` | Create an event | Organiser |
| `GET` | `/api/events/mine` | List organiser's events | Organiser |
| `POST` | `/api/events/:eventId/tiers` | Add a ticket tier | Event organiser |
| `POST` | `/api/events/:eventId/publish` | Publish event | Event organiser |
| `POST` | `/api/events/:eventId/unpublish` | Unpublish event | Event organiser |
| `GET` | `/api/events/:eventId/waitlist` | View event waitlist | Event organiser |
| `POST` | `/api/bookings` | Book tickets (optional attendee-scoped `Idempotency-Key`) | Attendee |
| `GET` | `/api/bookings/mine` | List own bookings | Attendee |
| `POST` | `/api/bookings/:bookingId/cancel` | Cancel own booking | Attendee |
| `POST` | `/api/bookings/check-in` | Validate and check in a ticket | Organiser or assigned staff |
| `POST` | `/api/waitlist` | Join a sold-out ticket tier's waitlist | Attendee |
| `GET` | `/api/waitlist/mine` | List own waitlist entries | Attendee |
| `DELETE` | `/api/waitlist/:entryId` | Leave a waitlist | Entry owner |
| `POST` | `/api/events/:eventId/staff` | Assign an attendee to event check-in | Event organiser |
| `GET` | `/api/events/:eventId/staff` | List event check-in staff | Event organiser |
| `DELETE` | `/api/events/:eventId/staff/:userId` | Remove event staff | Event organiser |

### Search parameters

`GET /api/events` supports `q`, `city`, `from`, `to`, `maxPriceCents`, `sort`, `page`, and `limit`. Dates should be ISO 8601 values. `sort` accepts `soonest` (default) or `latest`.

### Example: register an attendee

Request:

```http
POST /api/auth/register
Content-Type: application/json

{
  "name": "Ada Example",
  "email": "ada@example.com",
  "password": "ExamplePass123"
}
```

Successful response (`201`):

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "USER_ID",
      "name": "Ada Example",
      "email": "ada@example.com",
      "role": "attendee"
    },
    "token": "SIGNED_ACCESS_TOKEN"
  }
}
```

### Example: create an event (organiser)

Request:

```http
POST /api/events
Authorization: Bearer ORGANISER_ACCESS_TOKEN
Content-Type: application/json

{
  "title": "Lagos Developer Meetup",
  "description": "A community event for developers.",
  "venue": "LASU Main Auditorium",
  "city": "Lagos",
  "startAt": "2027-02-10T10:00:00.000Z",
  "endAt": "2027-02-10T16:00:00.000Z"
}
```

Successful response: `201 Created`, with the new unpublished event in `data.event`.

### Example: book tickets (attendee)

Request:

```http
POST /api/bookings
Authorization: Bearer ATTENDEE_ACCESS_TOKEN
Idempotency-Key: order-2027-001
Content-Type: application/json

{
  "eventId": "EVENT_ID",
  "tierId": "TICKET_TIER_ID",
  "quantity": 2
}
```

Successful response: `201 Created`, containing `data.booking` and a signed `data.ticketToken`. The token can be encoded as a QR code by a client and submitted to the check-in endpoint by authorised event staff.

`Idempotency-Key` is optional for existing clients. When supplied, it must be 8–128 ASCII letters, digits, dots, underscores, tildes or hyphens. The key is scoped to the authenticated attendee. Repeating the same key with the same `eventId`, `tierId` and `quantity` returns the original `201` response without reserving more tickets. Reusing that attendee's key with a different payload returns `409 Conflict`. Use a new key for a new booking. Requests without the header keep their previous behavior and are not idempotent. Successful keys do not expire automatically and remain reserved for that attendee unless the record is administratively removed.

Example conflict response:

```json
{
  "success": false,
  "error": {
    "message": "Idempotency-Key was already used with a different booking request."
  }
}
```

### Example: check in a ticket

Request:

```http
POST /api/bookings/check-in
Authorization: Bearer ORGANISER_OR_ASSIGNED_STAFF_ACCESS_TOKEN
Content-Type: application/json

{
  "ticketToken": "SIGNED_TICKET_TOKEN_FROM_BOOKING_RESPONSE"
}
```

Successful response: `200 OK` with `checkedIn: true`. A repeat check-in returns `409 Conflict` because the booking's check-in state is updated atomically.

### Response and error format

Successful responses use `{ "success": true, "data": ... }`. Errors use `{ "success": false, "error": { "message": "..." } }`. Common status codes are `400` (invalid input), `401` (missing or invalid authentication), `403` (insufficient role or event permission), `404` (not found), `409` (duplicate, sold-out, or conflicting state), and `500` (unexpected server error).

## Tests

Run the automated test suite:

```bash
npm test
```

Validate the OpenAPI document, schemas and references:

```bash
npm run validate:openapi
```

The suite covers token creation and tamper rejection, input validation, the health endpoint, API documentation delivery, unknown routes, registration validation, idempotent and transaction-safe booking/cancellation, concurrency, staff authorization, ticket check-in and waitlists. Integration tests start a temporary in-memory MongoDB replica set and clean up its test records; they do not read `.env` or connect to MongoDB Atlas. MongoDB Memory Server may download a MongoDB server binary the first time the suite runs.

## Deployment

For MongoDB Atlas, create a cluster, create a database user, allow the API host through Atlas Network Access, and set `MONGODB_URI` to the cluster connection URI with `event_ticketing` as the database name. Keep the URI and application secrets in environment variables or the host's secret manager; do not commit them. Atlas replica sets support the transactions used by booking and cancellation.

For production, install dependencies with `npm ci`, configure environment values through the hosting provider's secret manager, set `NODE_ENV=production`, restrict `CORS_ORIGIN` to the frontend origin, and serve the API over HTTPS. Start the production process with `npm start`. For local development, use `npm run dev`.

## Future improvements

- Integrate a payment provider and add payment verification / refund workflows.
- Automatically promote waitlisted attendees when tickets become available.
- Cache the MongoDB Memory Server binary in continuous integration to speed up test runs.
- Add email notifications, QR image generation, and downloadable attendee tickets.
- Add organiser analytics, audit logs, and deployment monitoring.

## Contributions

This repository is maintained for the GDG Lagos State University Backend Development Track. For proposed changes, open an issue describing the problem and submit a pull request with a clear description and relevant tests. Do not commit secrets, `.env` files, or personal data.

## Author

**Babashola Oluwapelumi Kolade**
GitHub: [@PelumiBabs24](https://github.com/PelumiBabs24)

## License

No open-source license has been selected for this project yet. All rights are reserved by the author unless a license is added to this repository.
