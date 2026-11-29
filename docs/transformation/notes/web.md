# WEB stream notes (wave 1)

Status: **in progress**. Updated after each increment (restarts are frequent).

## Plan / information architecture

- Public chrome: `components/layout/PublicChrome.tsx` (new home of the header/footer). `features/public/PublicChrome.tsx`
  becomes a one-line re-export so `SiteShell.tsx` (not ours) keeps importing it unchanged.
- Header: الأفراد · الشركات · الأسعار · الأنظمة · تسجيل الدخول · [جرّب العرض] (→ `/login#demo`), mobile drawer.
- New pathless layout route `routes/_public.tsx` (PublicLayout, no app shell) holding `/pricing`, `/individuals`,
  `/business`, and the auth pages `/login`, `/signup`, `/forgot-password`, `/reset-password` (moved from `_app/`,
  same URLs, `redirectIfAuthed` kept) so login/signup use the public look without editing `SiteShell`.
- `/` stays in `_app/index.tsx` (SiteShell already renders it in PublicLayout); `/sample` untouched.
- Landing: hero (real Nada Cream product stage kept) → problem → 3 steps → individuals vs businesses → live
  coverage (`authority_coverage()`, else link to `/rules`, no numbers) → pricing teaser → demo CTA.
- Pricing: `plan_catalog()` via `lib/api/billing.ts` (TanStack Query, lazy Supabase import), tabs individual/business,
  monthly/yearly toggle, SAR excl. 15% VAT, honest error/retry state.

## Progress

- [ ] notes file (this)
- [ ] billing.ts + pricing page + test
- [ ] public chrome + `_public` layout + moved auth routes
- [ ] landing rewrite, individuals/business pages
- [ ] auth pages redesign (testids preserved), `?plan=` stored in signup metadata
- [ ] privacy copy fix
- [ ] i18n cleanup (unused `land2`, `landing` namespaces)
- [ ] tests, browser check
