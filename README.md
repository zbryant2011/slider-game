# Loot Lane — Tactical Slider Looter-Shooter

**Play live on your phone or browser:** https://zbryant2011.github.io/slider-game/

An open-source mobile-first arcade slider shooter with **RPG loot tiers, random weapon affixes, shootable upgrade gates, destructible loot crates, floating damage numbers, and wave bosses** — zero microtransactions.

## Tech Stack
- **Language & Engine:** TypeScript + HTML5 2D Canvas (`60fps` custom game loop, fixed logical `420×760` portrait viewport scaled cleanly to Retina/HiDPI phone screens)
- **Bundler:** Vite
- **Sprites & App Icon:** Generated with Nano Banana (`generate_image`) and processed into despilled transparent PNGs via [`scripts/process_sprites.py`](scripts/process_sprites.py)
- **Audio:** Zero-asset procedural Web Audio API synthesizer (`src/game/audio.ts`)
- **Mobile Path:** Installable **PWA** (`public/manifest.json`) today, ready to wrap into a native iOS/Android app via **Capacitor** with zero game code rewrites

## Run Locally & Test on Your Phone

### 1. Start the local dev server on your computer
Make sure you have [Node.js 20+](https://nodejs.org/) installed, then:

```bash
git clone https://github.com/zbryant2011/slider-game.git
cd slider-game
npm install
npm run dev:phone
```

Vite will print a **Network URL**, e.g.:
```
➜  Network: http://192.168.1.42:5173/
```

### 2. Open on your phone (same Wi-Fi)
- Open that `http://<your-ip>:5173/` URL in **Safari (iPhone)** or **Chrome (Android)**.
- **Install to Home Screen (Full-Screen App Mode):**
  - **iPhone (Safari):** Tap the **Share** button → **Add to Home Screen** → **Add**.
  - **Android (Chrome):** Tap the **⋮ menu** → **Add to Home screen** / **Install app**.

> **Note:** On iOS Safari, local HTTP (`192.168.x.x`) lets you play right away; for full offline PWA caching & permanent URL without your computer running, deploy to **GitHub Pages** (free, HTTPS).

### 3. Optional: Wrap as a True Native App with Capacitor (Later)
When you want App Store / Play Store distribution or native plugins (haptics, Game Center, etc.):

```bash
npm install @capacitor/core @capacitor/cli
npx cap init "Loot Lane" "com.zbryant.lootlane" --web-dir dist
npm run build
npm install @capacitor/ios @capacitor/android
npx cap add ios     # Requires macOS + Xcode
npx cap add android # Works on macOS, Windows, or Linux with Android Studio
npx cap sync
```

## Project Structure
```
.github/workflows/
└── deploy-pages.yml  # Auto-builds and deploys dist/ to GitHub Pages on push to main
docs/
├── design/           # Game vision, theme, core loop, RPG loot & Phase 2 planning
└── epics/            # Vertical slice implementation epics (start with phase-1-core-prototype.md)
public/
├── icons/            # 192px & 512px PWA home-screen app icons (Nano Banana)
└── manifest.json     # Full-screen portrait PWA manifest
scripts/
└── process_sprites.py # Chroma-magenta (#FF00FF) removal, edge despill & PNG optimizer
src/
├── assets/sprites/   # Transparent PNG sprites generated via Nano Banana
├── game/
│   ├── types.ts      # Weapon, Rarity, Gate, Enemy, Crate, HUD interfaces
│   ├── loot.ts       # 5 RPG rarity tiers, 5 weapon archetypes, 7 affixes
│   ├── audio.ts      # Procedural Web Audio arcade sound effects
│   ├── sprites.ts    # Sprite preloader
│   └── engine.ts     # 60fps simulation, wave director, Canvas renderer, touch controls
├── main.ts           # HUD, Boss Loot Cache draft UI, localStorage high scores
└── style.css         # Mobile-first warm tactical UI
```

---

## Guide for AI Agents & Future Contributors

If you are a new agent picking up this repo, read this section (and `docs/design/` + `docs/epics/`) before making changes.

### 1. Owner Workflow & Testing Context
- **Mobile-first, phone-only dev loop:** The owner primarily develops and playtests from their **phone** via Antigravity and the live GitHub Pages site (`https://zbryant2011.github.io/slider-game/`), rather than running a local desktop dev server.
- **Auto-deploy on `main`:** Every push to `main` triggers [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) and updates the live phone app in ~25 seconds. Always run `npm run build` (`tsc && vite build`) locally and confirm zero errors before pushing.
- **Standalone HTML preview artifacts (if used in chat):** Use a classic inline `<script>` at the bottom of `<body>` (avoid `<script type="module" crossorigin>` in `<head>`), keep root/stage height safe against iframe collapse (`min-height` + `dvh`), and always write the full artifact via native file tools.

### 2. Stack Choices & Alternatives Considered
| Area | Current Choice | Considered / Future Path |
| :--- | :--- | :--- |
| **Game Engine & Language** | **TypeScript + Vanilla HTML5 2D Canvas + Vite** — fast 60fps arcade loop, tiny bundle, easy to read and iterate rapidly without framework overhead. | **React Native + Expo** (better suited for utility apps than 60fps bullet-hell loops) and **Godot** (native engine option if this eventually grows into a deeper commercial game). |
| **Mobile App Packaging** | **Installable PWA** (`public/manifest.json`, full-screen portrait mode via Safari/Chrome "Add to Home Screen") — zero App Store friction or \$99/yr Apple fee for personal playtesting. | **Capacitor** (`@capacitor/core`, `@capacitor/ios`, `@capacitor/android`) to wrap the existing `dist/` build into a native `.ipa`/`.apk` later with zero game-code rewrite (unlocking haptics, Game Center, store publishing). |
| **Hosting & Backend** | **GitHub Pages** (free HTTPS static hosting on this public repo; saves live in `localStorage`). | **Google Cloud Starter Tier / Always Free Tier** (**Cloud Run** + **Firestore** + **Firebase Auth** / **Firebase SQL Connect**) if/when we add cross-device cloud saves, a persistent RPG loot stash, user sign-in, or leaderboards. Intentionally deferred for now to avoid unnecessary backend complexity. |
| **Sprites & Visual Assets** | **Nano Banana** (Gemini image generation / Nano Banana 3) + [`scripts/process_sprites.py`](scripts/process_sprites.py) for transparent PNGs; procedural Canvas for energy gates, loot beams, tracers, and floating RPG damage numbers. | Open-source sprite packs or dedicated sprite sheets if animation frames (walk cycles, recoil states) are added later. |
| **Audio** | **Procedural Web Audio API** ([`src/game/audio.ts`](src/game/audio.ts)) — zero external audio files. | Lightweight `.mp3`/`.ogg` SFX + music stems if fuller sound design is desired later. |

### 3. Sprite Generation Pipeline (Nano Banana)
To keep new characters, enemies, bosses, or items visually cohesive:
1. Prompt Nano Banana for a **top-down overhead 2D mobile game sprite** with crisp dark outlines, vibrant hand-painted arcade art style, **no drop shadow, no ground**, centered with margin on a **flat solid pure neon magenta (`#FF00FF`) background**.
   - Player units should face **straight UP (north)**; enemies and bosses should face **straight DOWN (south)**.
2. Run the generated image through the chroma-key & despill script:
   ```bash
   python3 scripts/process_sprites.py <raw_image> src/assets/sprites/<name>.png 160 0
   ```
   *(Args: `<input> <output> [max_size=192] [rotate_deg=0]`; use `240` for bosses.)*
3. Import the PNG statically in [`src/game/sprites.ts`](src/game/sprites.ts) so Vite bundles/hashes it cleanly for GitHub Pages and single-file builds.

### 4. Technical Gotchas (Do Not Regress)
- **Mobile thumb sliding:** Keep `touch-action: none` and `overscroll-behavior: none` on `html`, `body`, `.app-shell`, `.game-stage`, and `#game-canvas`. Keep dedicated non-passive `touchstart`/`touchmove` listeners (bound to `#game-stage` / `window` and decoupled from `pointercancel`) so mobile browsers don't hijack horizontal drags. The middle ~74% of screen width maps to 100% of highway width (`roadPad = 0.13`) so one-handed thumb sweeps reach both guardrails without triggering OS edge-back gestures.
- **No mid-loop `enemies.splice()` during hits:** Weapons with piercing, splash AoE, or chain lightning can kill multiple enemies in one bullet step. Always set `e.dead = true` and filter dead enemies once at the end of `updateBullets()` to avoid `undefined` element crashes.
- **Relative asset paths:** Keep `base: './'` in [`vite.config.ts`](vite.config.ts) so assets resolve properly under both the GitHub Pages subpath (`/slider-game/`) and Capacitor WebViews.
- **iOS Safari Audio:** Always unlock `AudioContext` inside a direct user gesture (`touchstart`/`pointerdown`/`click`) and keep audio/storage calls wrapped in `try/catch`.
- **Performance caps:** Keep active bullet (`240`), particle (`140`), and damage-number (`55`) caps in place so big late-wave squads with rapid-fire / multishot weapons stay locked at 60fps on mobile GPUs.

