# Tests after deployment

From the repository, after `npm ci`:

```bash
node scripts/smoke-production.mjs https://saleem-app.vercel.app
```

It takes about a minute and only reads public pages. It checks that the site answers, security headers, that public
pages are prerendered, script caching, deep links, desktop and phone home page, plans and rules from the database, the
sample report and the login page. It ends with exit code 1 if a check fails.

To be sure that the new version is the one being tested, add its commit:

```bash
node scripts/smoke-production.mjs https://saleem-app.vercel.app --commit=$(git rev-parse HEAD)
```

To include two demo sign-ins:

```bash
node scripts/smoke-production.mjs https://saleem-app.vercel.app --demo
```

This writes demo-session rows, as any visitor's demo sign-in does, and nothing else. Any address works, including a
Vercel preview.

## What only this can prove

| Question | Check |
|---|---|
| Did Chromium install in Vercel's build? | "the build prerendered every public page" |
| Does Vercel serve `pricing/index.html` for `/pricing`? | "/pricing has its content before any script runs" |
| Real speed from Saudi Arabia | paint times in the output; repeat from a phone |

On 2026-12-24 the old deployment fails only the checks about prerendering and the cache time of the sample files. After your deployment all of
them should pass.
