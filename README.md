# Orbital Weight Observatory

An interactive 3D Solar System with live wall time, Bayer-dithered pixel rendering modes, and a 20-world planetary gravity and weight laboratory.

## Run & Build

```bash
npm install
npm run dev      # local development server
npm run build    # TypeScript check + production build into dist/
```

## Features

- **3D Solar System (Three.js)**: Sun with emissive photosphere and corona, eight planets, major moons orbiting their host planets (Moon, Io, Europa, Ganymede, Callisto, Titan, Enceladus, Triton), dwarf planets (Ceres, Pluto, Eris), an instanced asteroid belt and Kuiper belt.
- **Reliable local surfaces**: all textures ship locally in `public/textures/` with procedural fallback generation — no external texture hosts, no missing 4K downloads, and no `404` texture errors. Ultra Detail mode increases anisotropic filtering and device pixel ratio rather than requesting non-existent 4K files.
- **Three visual styles**: True Color (ACES tone mapping), Pixel Mono (Bayer 8×8 ordered dithering in a warm phosphor palette) and Pixel Color (dithered palette quantisation), with adjustable pixel block size.
- **Planet rendering details**: Earth normal map, ocean specular roughness inversion, night-side city lights (sun-direction aware), cloud deck, and Fresnel atmosphere rim glows; Saturn and Uranus ring systems; moon orbits around tilted host planets.
- **Guided viewpoints & camera tracking**: Lit side, Terminator, Polar, Night side, Close detail and Ring plane viewpoints, with smooth camera tracking that preserves user orbit/zoom.
- **Gravity Lab (20 worlds)**: One World bar/table view, heatmap matrix comparison, and Custom Gravity simulator with jump-height and hang-time physics. Crew supports up to 12 people with inline name/mass editing, KG/LB units, browser-local persistence, and full 20-world CSV export.
- **Live clock & timezone tools**: Local/UTC toggle, 12/24h format, IANA timezone selector, Julian Date and Unix epoch.
- **Responsive & resilient**: collapsible desktop rails, mobile bottom-sheet navigation (no horizontal overflow at 375 px), PWA manifest + network-first HTML service worker, and an interactive 2D orbital fallback when WebGL is unavailable or context is lost.

## Keyboard shortcuts

- `Enter` / `Esc` — dismiss intro (or close dialogs)
- `←` / `→` — cycle through worlds
- `Space` — pause/resume simulation (wall clock keeps running)
- `O` — system overview
- `1` / `2` / `3` — True Color / Pixel Mono / Pixel Color style

## Credits & data sources

- Planet and moon texture maps: adapted from the original Observatory build's bundled Solar System Scope maps (Solar System Scope, CC BY 4.0).
- Procedural maps for Titan, Enceladus, Triton, Pluto, Ceres and Eris and ring alpha strips: generated locally for this build.
- Gravity, mass and physical constants: NASA planetary fact sheets (links per body inside the World panel).
- Fonts: Space Grotesk and JetBrains Mono via `@fontsource` (OFL).
