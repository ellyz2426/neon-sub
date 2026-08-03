# Neon Sub VR

**Submarine Warfare Arcade** — A deep-sea submarine combat game built with [IWSDK](https://iwsdk.dev) (Meta's Immersive Web SDK).

## Play

🎮 [**Play Now**](https://ellyz2426.github.io/neon-sub/) — Works in browser and VR headsets.

## Features

### Core Gameplay
- **Deep-sea submarine combat** — pilot your submarine through hostile waters, firing torpedoes and dodging depth charges
- **7 enemy types** — Patrol boats, Hunters, Destroyers, Mines, Torpedo Boats, Gunboats, and massive Boss submarines
- **20 named waves** plus infinite scaling difficulty
- **Torpedo systems** — Standard, Spread-shot, and Homing torpedo modes with reload mechanics
- **Sonar pulse** — Reveals hidden enemies with a satisfying ping effect
- **Depth charge dodging** — Evade explosive charges from destroyers and bosses
- **3 depth levels** — Surface, Shallow, and Deep, each with dynamic lighting and fog changes
- **6 power-ups** — Spread Shot, Shield, Speed Boost, Sonar Charges, Extra Life, Homing Torpedoes
- **Combo scoring** — Chain kills for multiplier bonuses

### Game Modes
- **Arcade** — Classic wave survival
- **Speed Run** — Race against the clock (120 seconds)
- **Zen** — Relaxed mode with 99 lives
- **Challenge** — One life, maximum tension

### Visual & Audio
- **Ambient sea life** — Pulsing jellyfish and fish schools drift through the environment
- **Dynamic depth effects** — Fog density, lighting, and light ray visibility change with depth
- **Procedural underwater environment** — Coral reefs, swaying seaweed, terrain pillars, caustic lighting
- **4 color schemes** — Deep Sea, Abyss, Arctic, Volcanic
- **Particle effects** — Explosions, bubbles, torpedo trails, sonar rings, screen shake
- **Procedural audio** — Underwater ambient drone, sonar pings, 10+ sound effects

### XR & Controls
- **Full VR support** — Designed for Meta Quest headsets
- **XR controllers** — Left thumbstick movement, right trigger to fire, A/B buttons for sonar and depth
- **Keyboard controls** — WASD/Arrows movement, Space to fire, E for sonar, Q/Z for depth

### Persistence
- **Career statistics** — Games played, total score, high score, accuracy, best wave, and more
- **Settings persistence** — Volume and screen shake preferences saved locally

## Tech Stack

- [IWSDK 0.5.1](https://iwsdk.dev) — Meta's Immersive Web SDK
- ECS architecture with registered Systems
- UIKitML spatial UI panels (6 panels: Menu, HUD, Pause, Results, Settings, Stats)
- Procedural audio via Web Audio API
- TypeScript + Vite

## Controls

| Action | Keyboard | VR Controller |
|--------|----------|---------------|
| Move | WASD / Arrows | Left Thumbstick |
| Fire Torpedo | Space / K | Right Trigger |
| Sonar Pulse | E / J | Right A Button |
| Depth Up | Q | Left A Button |
| Depth Down | Z / X | Left B Button |
| Pause | Escape / P | Right B Button |

## Build #149 — IWSDK Daily Build Pipeline
Part of the automated daily WebXR game build series.
