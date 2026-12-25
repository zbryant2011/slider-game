# Agent Instructions — Loot Lane (`slider-game`)

## Standard Local Testing & Live Playtest Preview

Whenever you implement or modify gameplay, UI, or visuals and want the user to playtest before merging a PR, use this standard local preview workflow:

1. **Build & Type-Check First:**
   - Run `npm run build` (`tsc && vite build`) and `npm run build:single` to confirm zero TypeScript or bundle errors.
2. **Start Vite as a Persistent Daemon:**
   - Launch `npm run dev -- --port 5173 --strictPort` using `run_command` with `IsDaemon: true` so the server stays running after the turn finishes.
   - If the server is already running from an earlier turn, Vite HMR will pick up edits automatically.
3. **Surface the In-App Preview Card:**
   - Create or refresh a user-facing `.url.json` bookmark artifact (`UserFacing: true`) pointing to `http://localhost:5173` with a clear title and description of what is ready to playtest.
   - This lets the user click the preview card and playtest the branch directly inside Antigravity's built-in Preview pane before merging.
4. **Browser Verification:**
   - Verify changes visually and interactively in a mobile-portrait viewport (`430×932`) using the browser subagent, checking for zero console errors, clean HUD clearance, and responsive touch/pointer controls.
   - Use the in-game `DEV` drawer (`F9` / `` ` ``) to rapidly test weapon archetypes, rarities, Synth-Terminal drafts, Trooper Pack scaling, Lane Speed, Gate Claim modes, Loot-Speeders, and the Sector Boss.

## Project Engineering Conventions

- **Data-Driven Tuning:** Keep combat numbers, squad caps, weapon archetypes/affixes, class slots, and encounter timelines centralized in `src/game/config/` (`balance.ts`, `weapons.ts`, `classes.ts`, `encounters.ts`).
- **Strict TypeScript:** Respect `tsconfig.json` (`verbatimModuleSyntax: true` → use `import type` for type-only imports; `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`).
- **Git & Deployment Workflow:** Work on feature branches and open pull requests against `main`. Merging to `main` automatically builds and deploys to GitHub Pages via `.github/workflows/deploy-pages.yml`.
- **Design Scope:** Check `docs/design/` and `docs/epics/` before introducing new systems so work stays aligned with the current phase.
