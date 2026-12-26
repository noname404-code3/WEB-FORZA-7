# Coastline Motor Club — Open World Drive

A browser-based 3D free-roam driving prototype built with Three.js. The original 2D Highway Rush game has been expanded into a small, fictional open-world driving playground.

## Features

- Third-person chase camera and hood camera
- Drivable procedural 3D sports-car interpretations
- Garage with three selectable cars based on the first three vehicles in Car and Driver's Best Performance Sports Cars ranking: 2026 Chevrolet Corvette Stingray, 2026 Toyota GR Supra, and 2026 BMW Z4
- Fictional tropical map with a coastal loop, highland pass, cliffside road, palm valley, small town, lake, trees, rocks and route gates
- Automatic day/night cycle, plus manual time presets and cycle pause
- Speed display, gear indicator, minimap, keyboard controls and touch controls
- Runs as a static GitHub Pages site; no build step required

## Play

Enable GitHub Pages for this repository using **Deploy from a branch → main → /(root)**, then visit:

https://noname404-code3.github.io/car-game/

## Controls

| Control | Action |
|---|---|
| W / Up Arrow | Accelerate |
| S / Down Arrow | Brake, then reverse |
| N | Next map (coast, desert, snow) |
| M | Sound on/off |
| R | Reset car |
| A / Left Arrow | Steer left |
| D / Right Arrow | Steer right |
| Shift | Boost |
| Space | Handbrake |
| C | Switch chase / hood camera |
| G | Open garage |
| T | Cycle time preset |
| Esc | Pause / close garage |

Touch controls are shown on touch devices.

## Technology

- Three.js 0.170.0 loaded from jsDelivr using an import map
- HTML, CSS and JavaScript ES modules
- No npm install or build command required for GitHub Pages

The page needs an internet connection to load Three.js from the CDN. Use a current browser with WebGL support.

## Vehicle and asset notes

The vehicle names are used as a reference for the garage selection. The in-game meshes are original procedural approximations made for this prototype; they are not manufacturer CAD models, licensed 3D assets, or exact replicas. No manufacturer logos or Car and Driver photos/text are included.

Car and Driver source for the initial vehicle shortlist:
https://www.caranddriver.com/rankings/best-sports-cars/performance

## Project status

This is an early playable prototype, not a full commercial open-world racing game. It has a generated landscape and free-roam driving, but it does not yet include photorealistic scanned assets, traffic AI, missions, multiplayer, damage simulation, or a large handcrafted terrain.

## Using real 3D car models

Add `models/corvette.glb`, `models/supra.glb` or `models/z4.glb` (uncompressed GLB, with a licence that allows your use). The game scales it and uses it instead of the built-in car. Wheels on imported models do not spin. If a car faces backwards, rotate it 180° in Blender.

## Credits

Ferrari 458 Italia model by [vicent091036](https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6), CC BY 4.0, loaded from the three.js examples (repainted, new glass). Grass and sunset lighting images also load from the three.js examples.
