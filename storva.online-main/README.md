# STORVA

TanStack Start + React + TypeScript + Tailwind, with a Supabase backend.

## Run locally

1. Install Node.js 20 or newer.
2. Open `.env` in the project root and fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SERVICE_ROLE_KEY` from your Supabase project
   (Project Settings > API). Without them the public pages load, but sign-in and data do not work.
3. Run:

```sh
npm install
npm run dev
```

`npm run dev` opens http://localhost:8080 in your default browser. Restart it after editing `.env`.

## Other commands

```sh
npm run build       # production build -> .output/
npm run start       # run the production build (honours PORT)
npm test            # unit tests
npm run typecheck   # strict TypeScript check
```

## Notes

- `.env.example` documents every variable; `render.yaml` is the Render deployment blueprint.
- AI Studio, Gmail alerts and WhatsApp still use hosted connector services configured by `LOVABLE_API_KEY`;
  they stay off until that is set. Order e-mail alerts work with Brevo or Resend instead.
- See `docs/` and `MERGE-NOTES.md` for setup, deployment and migration details.
