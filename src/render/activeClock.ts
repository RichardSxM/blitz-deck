// Moved to `src/match/activeClock.ts` (spec 0012 AC-7) so the feedback director can read it
// without `match/` importing `render/`. Re-exported here for the render callers.
export { activeLeft, activeNowMs, fractionLeft } from '@/match/activeClock';
