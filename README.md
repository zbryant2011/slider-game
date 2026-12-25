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
src/
├── assets/sprites/   # Transparent PNG sprites generated via Nano Banana
├── game/
│   ├── types.ts      # Weapon, Rarity, Gate, Enemy, Crate, HUD interfaces
│   ├── loot.ts       # 5 RPG rarity tiers, 5 weapon archetypes, 7 affixes
│   ├── audio.ts      # Procedural Web Audio arcade sound effects
│   ├── sprites.ts    # Sprite preloader
│   └── engine.ts     # 60fps simulation, wave director, Canvas renderer
├── main.ts           # HUD, Boss Loot Cache draft UI, localStorage high scores
└── style.css         # Mobile-first warm tactical UI
scripts/
└── process_sprites.py # Chroma-magenta background removal + PNG optimizer
```
