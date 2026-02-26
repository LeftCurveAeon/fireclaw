# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

OC Firewall is a Node.js + TypeScript email firewall system that sits between email clients and upstream IMAP/SMTP providers. It provides SMTP filtering, IMAP proxying, and an admin dashboard for managing policies.

## Monorepo Structure

This is a pnpm workspace monorepo with two applications:

- `apps/server` - Backend service (SMTP firewall, IMAP proxy, REST API, SQLite database)
- `apps/web` - Next.js admin dashboard (React + Tailwind CSS)

## Development Commands

```bash
# Install dependencies (run from root)
pnpm install

# Run both server and web in development mode
pnpm dev

# Run server only
pnpm dev:server

# Run web frontend only
pnpm dev:web

# Type check both apps
pnpm typecheck

# Build both apps for production
pnpm build
```

### Server-specific commands (from apps/server):
```bash
# Development with hot reload
pnpm dev

# Build TypeScript to dist/
pnpm build

# Run compiled JavaScript
pnpm start

# Type check only
pnpm typecheck
```

### Web-specific commands (from apps/web):
```bash
# Development server (port 3000)
pnpm dev

# Production build
pnpm build

# Start production server
pnpm start

# Type check only
pnpm typecheck
```

## Architecture

### Server Application (`apps/server`)

The server is the core firewall engine, structured as follows:

**Entry Point**: `src/index.ts` - Bootstraps all services:
1. Initializes SQLite database
2. Starts HTTP API server (port 8787)
3. Starts SMTP firewall server (port 2525)
4. Starts IMAP proxy (port 1143)
5. Starts IMAP poller for inbound scanning

**Core Components**:
- `smtp/smtpFirewallServer.ts` - Receives SMTP mail, evaluates rules, either forwards to upstream or quarantines/rejects
- `imap/imapProxy.ts` - Proxies IMAP connections with local auth while isolating upstream credentials
- `imap/imapPoller.ts` - Periodically scans upstream INBOX for inbound mail that matches quarantine rules
- `api/httpServer.ts` - Express REST API for config, rules, blacklist, quarantine management
- `rules/evaluator.ts` - Rule engine that matches messages against rules and blacklist
- `db/database.ts` - SQLite schema and migrations
- `db/repository.ts` - Data access layer for config, rules, blacklist, quarantine
- `types/index.ts` - Shared TypeScript types

**Database Schema** (SQLite at `apps/server/data/firewall.db`):
- `config` - System configuration (stored as key-value pairs)
- `rules` - Email filtering rules (field, pattern, action, regex/case flags)
- `blacklist` - Blocked email addresses/domains
- `quarantine_messages` - Quarantined email records with metadata
- `sync_state` - IMAP poller state tracking

**Rule Actions**:
- `allow` - Pass through
- `flag` - Forward with flagging in metadata
- `quarantine` - Store locally, don't forward
- `reject` - Hard reject at SMTP level

**Rule Fields**: `from`, `to`, `subject`, `body`, `any`

**Module System**: Uses ES modules (`"type": "module"` in package.json, `.js` extensions in imports)

### Web Application (`apps/web`)

Next.js 14 app with App Router:
- `app/page.tsx` - Dashboard home (status, quarantine preview)
- `app/policies/rules/page.tsx` - Rule management
- `app/policies/blacklist/page.tsx` - Blacklist management
- `app/operations/quarantine/page.tsx` - Quarantine inbox
- `app/settings/` - Configuration pages
- `components/` - Reusable React components

Uses Tailwind CSS for styling. API calls go to `NEXT_PUBLIC_API_BASE` (default: http://localhost:8787).

## Important Implementation Details

### Environment Configuration

Configuration is loaded from `.env` file in the root directory. Copy `.env.example` to `.env` before development. Key variables:
- Ports for API, SMTP, IMAP proxy
- Upstream SMTP/IMAP credentials and connection settings
- Optional local authentication for SMTP/IMAP endpoints
- Feature toggles for IMAP proxy and polling

### IMAP Proxy Architecture

The IMAP proxy (`imapProxy.ts`) provides credential isolation:
1. Clients connect with local credentials (`IMAP_AUTH_USER/PASS`)
2. Proxy authenticates client locally
3. Proxy maintains upstream connection with upstream credentials
4. IMAP commands are passed through with filtering for quarantined messages

Quarantined messages are hidden from IMAP clients by filtering out their UIDs when listing messages.

### SMTP Firewall Flow

1. Client sends email to localhost:2525
2. `smtpFirewallServer.ts` receives and parses message
3. `evaluator.ts` checks against rules and blacklist in priority order
4. Based on action:
   - `allow`/`flag`: Forward via nodemailer to upstream SMTP
   - `quarantine`: Store in database, don't forward
   - `reject`: Return SMTP error code

### IMAP Poller

`imapPoller.ts` runs on an interval (default 45s) and:
1. Connects to upstream IMAP with upstream credentials
2. Scans INBOX for new messages since last sync
3. Evaluates each message against rules
4. Moves quarantined messages to `QUARANTINE_MAILBOX` (default: OC-QUARANTINE)
5. Records in `quarantine_messages` table with `imap_uid`

### TypeScript Configuration

Server uses `NodeNext` module resolution with ES modules. Imports must include `.js` extension even when importing `.ts` files (TypeScript convention for ES modules).

Web uses Next.js TypeScript defaults.

### Data Flow Between Apps

Web app → HTTP API (`/api/*` endpoints) → Server repository layer → SQLite database

No direct database access from web app; all data operations go through REST API.

## Testing Strategy

Currently no automated tests. Manual testing via:
1. SMTP: Configure email client to send via localhost:2525
2. IMAP: Configure email client to receive via localhost:1143
3. Web UI: Test rule/blacklist/quarantine management at localhost:3000

When adding tests, consider:
- Server: Unit tests for rule evaluator, integration tests for SMTP/IMAP flows
- Web: Component tests with React Testing Library
