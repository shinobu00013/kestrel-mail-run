# kestrel-mail-run

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/shinobu00013/kestrel-mail-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/shinobu00013/kestrel-mail-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Kestrel Mail Run** — a dawn courier flight over a flooded delta. Thread ten
golden rings before the sun climbs, and stay inside the pale **gust lanes**
between them: the tailwind charges your score multiplier up to ×5 and feeds
you speed. Drop mail capsules by parachute onto the glowing village docks
for bonus pay, while a crosswind that stiffens with every delivery tries to
push you off the line.

Chase view over patchwork paddies, a winding river and stilt villages, with
lit instruments (attitude, altitude, airspeed), a compass tape with heading,
throttle and crosswind readouts, procedural engine/wind audio, stall
warnings, pause, and a scored debrief with a persistent best.

Controls: ← → / A D bank and turn · ↑ ↓ climb and dive (mouse steers too) ·
W / S throttle · SPACE drop a mail capsule · P pause · M sound.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080 in a desktop browser
```

Hand-in check (Node 22.18+): `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`.

Screenshot poses: `game/index.html?shot=start|play|drop|end&seed=1`
(see `shots.json`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
