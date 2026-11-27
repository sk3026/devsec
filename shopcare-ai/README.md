# ShopCare AI

A full-stack customer-support and simulated-refund application. ShopCare combines a React support desk, FastAPI APIs, a relational database, a policy-aware AI agent, and a human-review queue. The standard local workflow runs entirely offline with SQLite and the deterministic agent. No payment provider is connected.

> This repository implements the Full-Stack AI Customer Support Platform requirements (assignment pages 1–4). It does not include the separate DevOps/Linux/Flask exercises.

## Features

- Customer registration, sign-in, order history, ticket creation, persisted chat, ticket status, and refund status.
- Support workspace with searchable/filterable tickets, order and conversation context, private notes, escalation triage, ticket status changes, and audited refund decisions.
- AI support tools for authenticated order lookup, local return-policy retrieval, server-validated simulated refunds, and human escalation.
- Application errors and events use JSON-formatted logs.
- SQLite by default; PostgreSQL can be selected with `DATABASE_URL`.
- Safe defaults: customers can only access their own orders, tickets, messages, and refunds. Staff-only operations are guarded by role checks.
- Category return windows: Electronics 7 days, Apparel 30 days, Home 14 days. Original tags and packaging must stay intact.
- Refund tickets start with a friendly issue-type question (including an optional custom explanation); freeform product complaints in an existing chat also offer the issue picker, including a poor sound/product quality option. After selection, the assistant explains applicable order status and policy before showing supported actions. Completed refunds are not promised another refund or replacement; customers can request Support Admin review instead. The selected issue is recorded with refund/replacement requests. Tag/packaging confirmation and in-process cancellation use explicit Yes/No buttons.
- Eligible delivered orders up to ₹5,000 are auto-approved; higher-value refunds are escalated for admin approval. Expired delivered orders are replacement/exchange only; in-process orders receive a full refund only after cancellation is confirmed.
- OpenAPI documentation at `/docs`.

## Requirements

For standalone mode:

- Python 3.11 or newer
- Node.js 20 or newer and npm

## Standalone mode (no cloud services or API keys)

Open two terminals in the `shopcare-ai` directory.

For optional local settings, create `backend/.env` from `.env.example` only if it does not already exist, then edit it. Leave `LLM_API_KEY` blank for deterministic offline support; never commit a real key.

```powershell
if (-not (Test-Path backend\.env)) { Copy-Item .env.example backend\.env }
```

### Terminal 1: API

PowerShell:

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

The backend defaults to `sqlite:///./shopcare.db`; the database and demo records are created automatically on startup. If PowerShell blocks activation, run `python -m pip install -r requirements.txt` using the virtual environment's Python directly: `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`, then start with `.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload`.

### Terminal 2: web app

```powershell
cd frontend
npm ci
npm run dev
```

Open <http://localhost:5173>. API documentation is at <http://localhost:8000/docs>.

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Customer | `customer@demo.com` | `Customer123!` |
| Customer | `customer2@demo.com` | `Customer123!` |
| Support admin | `admin@demo.com` | `Admin123!` |
| Legacy demo customer | `customer@shopcare.local` | `Customer123!` |
| Legacy support admin | `support@shopcare.local` | `Support123!` |

`customer@demo.com` has `ORD-101` through `ORD-108`, demonstrating delivered, in-process, refund-pending, refund-completed, replacement-requested, and cancelled statuses. `ORD-101` and `ORD-102` demonstrate automatic and admin-reviewed refunds; `ORD-103` demonstrates replacement-only eligibility after the Apparel return window. Signing out as `customer@demo.com` or `admin@demo.com` restores these demo orders and their sample tickets/refunds to their seeded states. Other customer accounts are never reset by logout. Registering a new account creates a customer account only.

## Configuration

Settings are read from environment variables (case-insensitive). When running from `backend`, settings can also be loaded from `backend/.env`; `.env.example` contains placeholders only.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./shopcare.db` | SQLAlchemy database URL; PostgreSQL is supported when configured. |
| `JWT_SECRET` | Local development-only value | Token-signing key; override for any shared/deployed environment. |
| `JWT_EXPIRY_MINUTES` | `720` | Access-token lifetime. |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated browser origins. |
| `LLM_API_KEY` | Blank | Blank selects deterministic offline order and policy answers. |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1` | Groq's OpenAI-compatible API base URL. |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Groq-hosted model ID. |

To use Groq, set `LLM_API_KEY` to your Groq API key in `backend/.env` or the process environment. With the key blank, ShopCare answers locally from verified order records and deterministic policy rules, and includes a relevant keyword-retrieved policy excerpt for policy questions. With a key present, informational questions receive query-relevant policy excerpts plus verified order, delivery-date, refund-status, and ticket facts. Informational turns cannot invoke action tools; return, replacement, cancellation, and confirmation steps remain server-validated. The demo does not connect to payment or courier services, so the assistant will not invent payment or pickup dates.

## API overview

| Area | Routes |
|---|---|
| Authentication | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Orders | `GET /api/orders`, `GET /api/orders/{id}` |
| Tickets | `POST /api/tickets`, `GET /api/tickets`, `GET /api/tickets/{id}`, `PATCH /api/tickets/{id}/status` |
| Messages | `GET /api/tickets/{id}/messages`, `POST /api/tickets/{id}/messages` |
| Refunds | `GET /api/refunds`, `POST /api/refunds` (supports the `Idempotency-Key` header) |
| Escalations | `GET /api/escalations`, `POST /api/tickets/{id}/escalations`, `PATCH /api/escalations/{id}` |
| Staff tools | `GET /api/admin/orders/{id}`, `POST /api/tickets/{id}/notes` |

All non-authentication business routes require a bearer JWT. Escalation review, ticket status changes, internal notes, and administrative order lookup require the `admin` role. API errors use FastAPI's structured detail responses; validation and service/database errors return explicit error responses. Swagger provides the complete request/response definitions.

## Database and policy retrieval

The SQLAlchemy schema initializes repeatably at application startup, with foreign keys, uniqueness/check constraints and indexes. Startup also backfills order numbers on existing databases and adds the order-number/tag-confirmation columns without dropping existing data. Tables include `users`, `orders`, `tickets`, `messages`, `refunds`, `escalations`, and `audit_events`. `backend/app/policy.md` is the inspectable policy source; the agent performs local policy retrieval rather than relying on external vector services.

## Architecture

```mermaid
flowchart LR
  Customer[Customer browser] --> React[React + Vite]
  Staff[Support staff browser] --> React
  React -->|JWT REST / OpenAPI| API[FastAPI]
  API --> Auth[JWT auth + role checks]
  Auth --> Agent[Support agent]
  Auth --> Services[Business services + audit events]
  Agent --> OrderTool[get authenticated order]
  Agent --> PolicyTool[Keyword policy retrieval]
  Agent --> RefundTool[Validated simulated refund]
  Agent --> EscalationTool[Human escalation]
  OrderTool --> Services
  PolicyTool --> Policy[(Local policy.md)]
  RefundTool --> Services
  EscalationTool --> Services
  Services --> DB[(SQLite default / configured PostgreSQL)]
  Services --> Review[Support review dashboard]
  Review -->|approve / reject / request info| Services
```

## ER diagram

```mermaid
erDiagram
  USERS ||--o{ ORDERS : owns
  USERS ||--o{ TICKETS : opens
  ORDERS o|--o{ TICKETS : relates_to
  TICKETS ||--o{ MESSAGES : contains
  ORDERS ||--o{ REFUNDS : may_have
  TICKETS ||--o{ REFUNDS : tracks
  USERS ||--o{ REFUNDS : requests
  TICKETS ||--o{ ESCALATIONS : escalates
  REFUNDS o|--o{ ESCALATIONS : review_for
  USERS ||--o{ AUDIT_EVENTS : acts
  USERS {
    int id PK
    string name
    string email UK
    string password_hash
    string role
    datetime created_at
  }
  ORDERS {
    int id PK
    string order_number UK
    int customer_id FK
    string status
    date delivery_date
    decimal total_amount
    string item_name
    string category
  }
  TICKETS {
    int id PK
    int customer_id FK
    int order_id FK
    string subject
    string description
    string category
    string status
    string priority
    datetime created_at
  }
  MESSAGES {
    int id PK
    int ticket_id FK
    string sender_type
    string content
    datetime created_at
  }
  REFUNDS {
    int id PK
    int order_id FK
    int ticket_id FK
    decimal amount
    string reason
    string status
    bool tags_confirmed
    int requested_by FK
    int reviewed_by FK
    string idempotency_key UK
  }
  ESCALATIONS {
    int id PK
    int ticket_id FK
    int refund_id FK
    string summary
    string priority
    string decision
    string internal_note
    datetime created_at
  }
  AUDIT_EVENTS {
    int id PK
    int actor_id FK
    string action
    string entity_type
    int entity_id
    datetime created_at
  }
```

## Tests

From `shopcare-ai/backend` with the virtual environment active:

```powershell
pytest -q
```

The integration suite covers authentication/record ownership, ticket creation and conversation, missing-order clarification, policy retrieval, freeform and structured product-issue flows, safe handling of completed-refund complaints, category-specific expiry, affirmative and negative tag/cancellation confirmations, return/replacement reason recording, automatic and high-value refunds, approval/rejection status transitions, replacement requests, idempotent seeding, prompt injection, and simulated database failure.

## Live walkthrough checklist

The application is ready for an evaluator walkthrough: sign in as the customer, inspect orders, open a return ticket, choose whether tags and packaging are intact, and review the resulting status. Try cancelling an in-process order with both Yes and No. Then sign in as support, inspect an escalated refund, and approve/reject/request information. The above steps are also suitable as a 5–10 minute recorded demo script.
