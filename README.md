# MEW Frontend (Vue 3)

Modern, responsive, Arabic RTL single-page app for the Laravel 13 API in `../laravel/`.
It replaces the previous Blade/Alpine frontend with full feature parity.

## Stack

- Vue 3 + TypeScript + Vite, Vue Router, Pinia, TanStack Vue Query, axios
- shadcn-vue-style components (reka-ui primitives in `src/components/ui/`) + Tailwind CSS v4
- lucide icons, vue-sonner toasts
- Dark mode (toggle in the topbar), fully responsive (sidebar → drawer on mobile)

## Run locally (both servers)

```bash
# Terminal 1 — backend (from ../laravel)
php artisan serve            # http://localhost:8000

# Terminal 2 — frontend
npm install
npm run dev                  # http://localhost:5173
```

Copy `.env.example` to `.env` if your API is not on `http://localhost:8000` (`VITE_API_URL`). Set `VITE_APP_NAME` in `.env` to change the app name per project. The format is `"Full title | Short name"`; the short name is used on the installed app icon.
The dev server **must** stay on port 5173 — the backend's `SANCTUM_STATEFUL_DOMAINS`
expects it. Seeded accounts (password `password`): `hazem` (superAdmin),
`mahmoud` (admin), `user` (user).

## Authentication

Sanctum **stateful cookie** auth: the app first calls `GET /sanctum/csrf-cookie`, then
login sets the session cookie — no tokens are stored in `localStorage`. Axios is created
with `withCredentials`; a 419 refreshes the CSRF cookie and retries once, a 401 clears the
session and redirects to `/login`. In production the SPA and API must share a registrable
domain (e.g. `app.example.com` + `api.example.com`) for cookies to be sent.

## Screens (feature parity with the old app)

| Route | Screen |
|---|---|
| `/documents` | Landing screen: infinite-scroll documents, multi-filter bar, create/edit form, details dialog with draggable steps and attachments upload |
| `/letters` | Issued letters with original/normal PDF actions |
| `/reports` | Contract picker + printable contract sheet (inline Infos, Actions incl. milestones) |
| `/contracts`, `/stakeholders`, `/tags` | Reference CRUD with inline active toggles |
| `/users` | User management (superAdmin only) |
| `/meetings`, `/vacations` | Arabic month calendars with CRUD dialogs |
| `/profile` | Account data + password change |
| `/login` | Login (no public registration or password reset, as before) |

Navigation is role-gated exactly like the old `@can` checks; the API enforces the same
rules server-side.

## Scripts

```bash
npm run dev        # development server (port 5173)
npm run build      # typecheck + production build to dist/
npm run test       # Vitest unit/component tests
npm run typecheck  # vue-tsc only
```
