# Amber Labyrinth

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/ishiemon/amber-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/ishiemon/amber-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Race a dying lantern through mazes that map themselves as you run. **Amber Labyrinth** is a 2.5D top-down maze game for the [make.fun](https://make.fun) bounty [best-maze-game-20261212-1200](https://make.fun/bounty/best-maze-game-20261212-1200): 12 mazes across 3 tiers (Sunlit Cloister, Sunken Archive, Obsidian Vault), 3 lantern shards per maze, a fog-of-war Cartographer's Map that inks itself in as you explore, a lantern oil gauge that is always draining, and a timed, move-counted run with a par score on every maze.

## Play

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. The game is fully static and offline: no build step, no network requests, every asset is a file under `game/` or synthesized at runtime (Web Audio, zero audio files).

- **WASD / Arrow keys** — move cell to cell
- **Mouse** — hover to preview the shortest path, left-click to walk it, right-click to fire a Flare
- **Space** — Lantern Flare: spends oil to ping the nearest shard and the exit, and inks walls onto your map
- **R** — retry after the lantern goes out · **M** — mute

Collect lantern shards to refill oil, light Waystone Braziers in the deeper tiers, and reach the emerald Exit Portal before the light dies. Every clear ends with a Cartographer's Debrief: your route against the par route, time, moves vs par, shards, mapped %, and 1–3 stars.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library.

## License

MIT — see `LICENSE`.
