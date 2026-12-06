# Tarterie Sophie

Handgemaakte taarten en tartelettes — public site, admin dashboard, and the
backend services that support them.

## Structure

```
frontend/   The Vite + React app (public site + /admin dashboard).
            This is the ONLY folder your web host needs — hand it this
            folder (or its built dist/) to publish the site.

backend/    Everything that is NOT part of the published site.
  supabase/   DB migrations + Edge Functions. Deployed to Supabase itself
              (via the Supabase CLI), not to your web server.
  invoicing/  Trigger.dev v4 project that emails PDF invoices when an
              order is accepted. Deployed to trigger.dev, not to your
              web server.
  scripts/    One-off admin/migration scripts, run locally by hand.
              Never deployed anywhere.
```

Nothing in `backend/` is required to build or serve the site — it only
talks to Supabase and trigger.dev directly, on its own deploy path.

## Where each piece deploys, and how

| Folder | Deploys to | How |
| --- | --- | --- |
| `frontend/` | Your web host | `cd frontend && npm install && npm run build`, then upload/serve `frontend/dist/` |
| `backend/supabase/` | Supabase | `npx supabase db push --remote` (migrations — without `--remote` current CLIs target a local Docker database), `npx supabase functions deploy <name>` (Edge Functions) — run from inside `backend/supabase/` |
| `backend/invoicing/` | trigger.dev | `cd backend/invoicing && npm install && npm run deploy` (uses the CLI version matching the pinned SDK) |
| `backend/scripts/` | Nowhere — local only | `cd backend/scripts && npm install && npm run migrate:products` |

## Env files

Every piece that talks to Supabase has its own `.env.example` — copy it to
`.env.local` and fill in real values. Never commit `.env.local`.

| File | Contains | Sensitivity |
| --- | --- | --- |
| `frontend/.env.example` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Public — the anon key is safe in the browser bundle, protected by Row Level Security |
| `backend/scripts/.env.example` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Secret — service role key bypasses RLS, local use only |
| `backend/invoicing/.env.example` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `COMPOSIO_API_KEY`, `COMPOSIO_OUTLOOK_CONNECTED_ACCOUNT_ID` | Secret — for local `trigger.dev dev` runs only; production values live in the trigger.dev dashboard (Project Settings → Environment Variables) |

Optional: `VITE_TURNSTILE_SITE_KEY` in `frontend/` (see "Spam protection" below).

Two more secrets exist but aren't files — they're set directly against the
services that use them:
- **Supabase Edge Function secrets** (`TRIGGER_SECRET_KEY`, plus
  `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` for the functions that need
  them) — set via `supabase secrets set`, visible in the Supabase
  dashboard under Edge Functions → Secrets.
- **trigger.dev prod env vars** — set in the trigger.dev dashboard under
  Project Settings → Environment Variables → `prod`.

## Spam protection on the public forms

The contact form, workshop signup and order form never write to the database
or send mail directly. They call an Edge Function (`send-contact-message`,
`submit-order`) that first runs `backend/supabase/functions/_shared/botCheck.ts`:

1. **Honeypot** — a hidden `website` field only bots fill in.
2. **Fill time** — forms sent within 2 seconds of opening are bots.
3. **Cloudflare Turnstile** — optional, off until its keys exist.

Requests caught by 1 or 2 get a fake "ok" and are dropped silently. Contact
messages that still contain a link or random-letter gibberish arrive with
`[mogelijk spam]` in the subject (labelled, never dropped).
`submit-order` also validates every field, forces `status = 'pending'`,
recomputes the price from the items and rate-limits (5 orders per e-mail per
day, 30 orders per hour overall). The public has no insert rights on `orders`
(migration `0019`).

**Turning Turnstile on** (Cloudflare dashboard → Turnstile → add site
`tarteriesophie.com`, mode "Managed"), in this order:
1. Set `VITE_TURNSTILE_SITE_KEY` in Vercel (Project → Settings → Environment
   Variables) and redeploy the site.
2. Then `supabase secrets set TURNSTILE_SECRET_KEY=...` from `backend/supabase/`.

Doing step 2 first makes every form submission fail until step 1 is live.

See `backend/invoicing/README.md` for the full wiring diagram between
Supabase, the Edge Function, and trigger.dev.
