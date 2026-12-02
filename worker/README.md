# ShootCut AI Worker

Free-plan Cloudflare Worker that lets the static site reach Workers AI (browsers cannot call it directly).
Deploy: paste `index.js` in a new Worker (dashboard), add the Workers AI binding named `AI`, then set the Worker address in `src/lib/ai/config.ts`.
Free plan only: when the daily free allowance is used up it answers 429 and the site moves to the next service.
