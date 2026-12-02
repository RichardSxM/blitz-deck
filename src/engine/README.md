# src/engine

PURE TypeScript rules engine: state, moves, rules, events, `view()`, `nextDeadline()`, seeded PRNG.

Import rule (spec 0001, rule 1): import only from `src/engine/` and `src/bots/` and the TS standard library.
No `react`, `react-native`, `expo*`, `zustand`, timers, `Date.now()` or `Math.random()`.
State and moves are plain JSON (rule 3). Built by feature #3.
