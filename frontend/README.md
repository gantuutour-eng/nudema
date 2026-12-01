# Nudema React UI

An opt-in React + TypeScript application using the existing Cloudflare APIs. The
design follows the Ohouse reference's white surfaces, blue `#00A1FF` actions,
photo-led cards, thin separators and 8px controls, with Nudema's own logo,
Mongolian copy and merchant content.

## Included screens

| Screen                              | Preview URL                                          |
| ----------------------------------- | ---------------------------------------------------- |
| Customer home / category drawer     | `/?ui=react`                                         |
| Product search / filters            | `/search?ui=react`                                   |
| Product details / purchase controls | `/product?id=3&ui=react`                             |
| Admin product list                  | `/admin?ui=react`                                    |
| Admin create / edit                 | `/admin?edit=new&ui=react`, `/admin?edit=3&ui=react` |
| Shared component gallery            | `/design-system?ui=react`                            |

The default storefront, checkout, account, Google login, and other admin modules
retain their operational URLs. Admin links to the unconverted modules preserve
the existing `section` parameter. Do not route from an admin page to a customer
page with React Router: the existing store deliberately chooses private or public
cache scope at document startup. Use a normal anchor to cross that boundary.

## Local development

Use Node 24.12.0 (the version in `.node-version`).

```powershell
npm ci
npm run build
npm run dev:api
```

Open `http://localhost:4323/?ui=react`. The preview server reads only the live
**public** catalog to seed an isolated, in-memory SQLite database. It uses the
production handlers for admin/public reads, inventory saves and image uploads,
and binds only to `127.0.0.1`. Local edits and uploaded WebP images disappear on
restart. It never writes to Cloudflare D1 or R2. For offline seed data, pass a
previously downloaded public JSON file: `npm run dev:api -- C:/path/catalog.json`.

For hot reload, keep the API server running, then run `npm run dev` in a second
terminal and open `http://127.0.0.1:5173/?ui=react`. Cart/account/checkout testing
uses the built preview on port 4323, where the existing HTML pages are served.

## Shared system and integration boundaries

- `src/styles.css`: color, type, spacing and control tokens plus responsive layouts.
- Manrope's Latin/Cyrillic WOFF2 files are hosted locally and bundled with their SIL Open Font License, avoiding a blocking Google Fonts request.
- `src/components/ui.tsx`: buttons, fields, icons, focus-managed drawer, notices and toast.
- `src/lib/store.ts`: stable `useSyncExternalStore` snapshots for `NudemaStore` and the existing cart.
- `src/lib/product-editor.ts`: draft validation and a merge that retains non-edited metadata and latest stock.
- `src/lib/images.ts`: gallery `standard-v1` (1600px, WebP .82) and detail `detail-v3` (2000px / 32MP, WebP .96), matching the operational uploader.
- `NudemaStore.saveProductsAsync`: product-only server-confirmed save, with stock concurrency checks. `catalog.saveAsync` is reserved for taxonomy edits, which intentionally preserve stock.
- Admin identity and role checks come from `/api/admin/state`. The existing server middleware remains authoritative. No client-side credential or role bypass is added to deployed pages.
- React admin Google sign-in returns active members to `/admin?ui=react` using the existing browser-bound OAuth state. Pending invitees still accept through the existing onboarding screen.

Do not add another legacy theme stylesheet or mount the generated DC runtime
inside the React root. The two classic store/cart scripts in `index.html` are
intentional compatibility adapters; Vite leaves them as external scripts.

## Verification and deployment

```powershell
npm run test:ui
npm run build
npm run format:ui
node .check-bindings.js
node .smoke-test.js
```

The Cloudflare project currently deploys the repository root as static assets.
The `react-ui/` production build is checked in so that the existing build command
can serve the opt-in UI without account/configuration changes. Whenever React
sources change, run `npm run build` and commit the regenerated directory with
the source changes. Hashed assets use immutable cache headers; opt-in HTML stays
uncached and `noindex`. Routes without `ui=react` keep the existing application.

Before a broader rollout, review the five screens and component gallery on both
mobile and desktop. The remaining customer/admin pages are a later migration,
not links to blank placeholder screens.
