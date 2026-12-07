[![Make.fun bounty](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Rank](https://make.fun/badge/best-soccer-game-20261207-1600/duyplus2022/floodlight-pitch/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![Reward](https://make.fun/badge/best-soccer-game-20261207-1600/duyplus2022/floodlight-pitch/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

# Floodlight Pitch — Tactical 5v5 Stadium Soccer

A complete night-stadium soccer game for the make.fun best soccer game bounty.
SOLARIS FC (red-gold) meet VANGUARD SC (blue-white) in a 90-minute 5v5 match under
the floodlights: a marked pitch, two goals with rippling nets, a roaring four-sided
crowd, and a full-time report.

## How to play

- **WASD / Arrow keys** — move the controlled player (gold ring)
- **Left mouse / Space (hold)** — charge a rising shot, release to shoot toward the mouse
- **Right mouse / J** — pass to the best open teammate (green chevron)
- **K** — lofted through-ball over the defence
- **Shift** — sprint (drains STAMINA; tired players run slower and shoot less true)
- **E / P (hold)** — call the team press (drains PRESS energy)
- **Q** — switch to the nearest teammate
- **F / Tab** — cycle tactics: BALANCED 1-2-1, HIGH PRESS, FAST COUNTER
- **Enter / click** — kick off; **R / click** — play again after full time
- **M** — mute

## What is inside

- 2.5D ball physics: rising shots with a real height axis, Magnus curve, bounces,
  post and crossbar deflections, net containment
- Tactical AI: passing-lane scoring, support runs, pressing triggers, diving keepers
  who parry hard shots
- Broadcast presentation: scoreboard, 00:00 → 90:00 clock, possession and shots bug,
  stamina and press meters, live commentary ticker, goal banner, confetti, and a
  procedural Web Audio crowd (no audio files, no network)
- Deterministic screenshot mode: `?shot=cover|pass|goal|fulltime` renders a fixed
  moment through the live engine

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Pure static files under `game/` — no build step, no network request, no library.
`main.ts` hands the game in to make.fun (copies `game/` and `screenshots/` to
`/output` and writes `dossier.json`).

MIT licensed. Original names, art, and sounds throughout.

## Engineering notes

- Fixed 60 Hz simulation, decoupled from the display rate.
- A ball fresh off a boot cannot be caught for 0.15 s (`ball.noCatch`), so a
  pass or shot always travels instead of being swallowed in the same frame by
  a defender standing at the kicker's feet.
- `?seed=<text|number>` re-seeds the match; `?shot=cover|pass|goal|fulltime`
  renders one deterministic frame through the live engine.
