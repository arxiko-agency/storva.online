<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Dashboard pages live under the pathless `_dashboard` layout route, which only mounts the shell and renders children through `<Outlet />`; add a page as a file in `src/routes/_dashboard/`.
- The shared sidebar, header and their menus live in `src/components/app-shell.tsx`; a new page is added to its nav list. Why: one place owns navigation.
- Demo pages keep typed mock data at the top of their own route file; real Products and Orders use authenticated server functions and Query-backed loaders in `src/lib/commerce.functions.ts`. Why: persistent private data must not fall back to mock lists.
- Format money with `inr()` and counts with `num()` from `src/lib/format.ts`, never by hand. Why: every amount must read the same way.
- Lists render through `DataList` (`src/components/data-list.tsx`) so they are tables on desktop and stacked cards on mobile. Why: no horizontal page scroll.
- Page headers, badges, empty states, filter chips and the demo toast come from `src/components/dash.tsx`; route `head()` uses `pageHead()` from `src/lib/head.ts`.

- Shared demo gift-code and AI sheets live in `src/components/demo-tools.tsx`; pages open them via `useDemoActions()` provided by the shell. Why: one consistent set of overlays across the workspace.
- Overview range, chart and demo-preview controls use validated URL search state; pure date and aggregation helpers live in `src/lib/overview.ts`. Why: shareable views and testable chart calculations.
- New destination pages are explicitly demo-only until real services are requested; admin navigation visibility is not authorization. Why: never imply real accounts, payments or platform access.
- Real merchant pages live under `_authenticated/_dashboard`; demo pages remain under public `_dashboard`. Why: the managed authentication gate protects private screens without hiding demo destinations.
- Root `AccountProvider` owns the single auth-state listener and cache-safe sign-out; auth and password recovery are public routes. Why: identity changes and recovery must work without redirect loops or stale private data.
- New manual orders start Pending, and shipment status changes never book carriers or charge customers. Why: recording an order is not proof of an external payment or carrier transaction.
- Profiles are created by an Auth lifecycle trigger and updated through owner-scoped server functions; profile values never authorize privileges. Why: profile edits must remain private and cannot escalate access.
- The Store Editor (`_dashboard/design.tsx`) reads and writes the real storefront theme through `src/lib/theme.functions.ts` (`getThemeEditor`, `saveThemeDraft`, `publishTheme`, version restore/delete) and AI design through `runAiDesignAssistant`; `src/lib/design-adapter.ts` maps editor state to the `Theme` JSON in `store_themes`/`theme_versions`. Why: the editor must only offer settings the storefront schema can store, and unexposed theme fields must survive a save.
