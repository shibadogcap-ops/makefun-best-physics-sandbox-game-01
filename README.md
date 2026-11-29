# TOPPLEWORKS

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/shibadogcap-ops/makefun-best-physics-sandbox-game-01/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/shibadogcap-ops/makefun-best-physics-sandbox-game-01/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

TOPPLEWORKS is an original 2D physics sandbox where you are the engineer, the wrecking crew, and the arsonist all at once. Spawn balls, crates, planks, beams and wheels from a toolbox of parts, weld them together into towers, bridges, catapults and other glorious contraptions, then let the simulation do what it does best: physics. Watch your carefully balanced tower fold like a house of cards, your ambitious bridge sag and snap under load, and your flying wreckage bounce, roll and settle in satisfying ways.

Beyond free play, TOPPLEWORKS hands you build challenges to test your structural instincts: bridge the gap with as few parts as possible, survive the quake that rattles the ground beneath your creation, and knock down the targets with a precisely aimed trebuchet. Every run is a fresh experiment — tweak the welds, swap a plank for a beam, add a wheel for mobility, and try again until the collapse is exactly as dramatic as you imagined.

How to play: mouse to place parts, keys 1-9 pick tools, Space pauses, G toggles gravity, C clears.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

The game is plain static files under `game/` — ES modules, canvas art and a WebAudio synth, with no build step and no network access required. Running `node main.ts` with `MAKEFUN_OUTPUT_DIR` set copies `game/` and `screenshots/` into that directory and writes `dossier.json` there for make.fun.
