# Tarterie Sophie — frontend

The public site and the `/admin` dashboard (Vite, React 19, TypeScript,
Tailwind v4). See the root `README.md` for how the whole project fits
together and deploys.

```bash
npm install
npm run dev      # local dev server
npm run build    # type-check + production build into dist/
npm run lint     # oxlint
```

Copy `.env.example` to `.env.local` and fill in the Supabase URL and anon key.

- `src/pages/` — public pages; their text comes from Supabase (`page_content`
  and friends), editable by Sophie under `/admin/site/*`.
- `src/admin/` — the dashboard, lazy-loaded so public visitors never download it.
- `src/lib/supabase/` — every database / Edge Function call.
- Public forms use `useBotGuard()` (`src/lib/useBotGuard.tsx`) for spam protection.

The data-seeding scripts live in `backend/scripts/`, not here.
