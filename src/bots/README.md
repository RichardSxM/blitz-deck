# src/bots

PURE bot policies (spec 0005). Same purity rule as `src/engine/` (spec 0001, rule 1): import only `src/engine/` and the TS standard library. No timers, `Date.now()` or `Math.random()`.

- `roster.ts`: `BOT_ROSTER` (Volt Aggro, Nova Careful, Pixel Chaos) and `drawLineup(seed, opponents)`, a seeded shuffle from the `LINEUP_STREAM`.
- `tuning.ts`: every number. `STYLES` per personality (never changes with difficulty, chain weights included), `SKILLS` per difficulty (`slip`, `blitzMiss`, `lateCall`, `awareness`, `chainCap`). The arena suites judge these numbers.
- `policy.ts`: `makeBotPolicy(id, difficulty)` returns an engine `Policy`. It lists candidates from `view(state, seat)`, scores them, and plays the best one unless it slips. With chains on (spec 0007) it adds chain candidates from the engine's `chainNext` after the singles, in the order AC-18 fixes, so no run or set rule is copied here. `botThinkMs` and `lateCallDelay` are drawn by the runner from the same seat stream, in the order the spec fixes (late call draws, then decision, then think time).
- `arena.ts`: a headless driver that runs the runner's scheduling algorithm with one policy per seat, for the win rate and style fingerprint suites. `twists` runs Blitz tables; the chain counters feed the spec 0007 AC-21 suites. `ARENA_MEASURE=blitz npx jest arenaMeasure` prints the chain sweep.
- `starter.ts`: the spec 0004 starter bot. The runner no longer uses it; it is the casual player stand in for the arena tests.
