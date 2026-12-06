// Spec 0012 AC-2, AC-3, AC-4, AC-5, AC-8: every Cue table row, the beat offsets, rising chains,
// bots sitting back, and the fuse loop's beats.
import {
  CLASSIC_DECK_SIZE,
  cardOf,
  createMatch,
  resolveRules,
  view,
  type EngineEventType,
  type PlayerView,
} from '@/engine';
import { batchDurations, CHAIN_STAGGER_MS, cardsPlayedMs } from '@/match/budget';
import type { FilteredEvent } from '@/match/events';
import { BOT_GAIN, chainRate } from '@/services/audio/mix';

import { CUE_MAP, cuesFor, type Cue, type SoundCue } from '../cueMap';

const BASE = (() => {
  const { state } = createMatch({ seed: 3, rules: resolveRules('classic', { seats: 4 }) });
  return view(state, 0);
})();

function batch(events: FilteredEvent[], v: PlayerView = BASE, durations?: number[]) {
  return { events, durations: durations ?? batchDurations(events), view: v };
}

const sounds = (cues: Cue[]) => cues.filter((c): c is SoundCue => c.kind === 'sound');
const ids = (cues: Cue[]) => sounds(cues).map((c) => c.id);
const one = (events: FilteredEvent[], v?: PlayerView) => sounds(cuesFor(batch(events, v)));

const ev = <T extends FilteredEvent>(e: T) => e;
const played = (seat: number, cards: number[]) => ev({ type: 'cardsPlayed', at: 0, seat, cards });

describe('cue map coverage (AC-2)', () => {
  it('maps all 32 engine event types', () => {
    expect(Object.keys(CUE_MAP)).toHaveLength(32);
  });

  it.each<EngineEventType>([
    'matchCreated',
    'drawSkipped',
    'slamWindowClosed',
    'moveHeld',
    'meterChanged',
    'frozen',
    'shieldUp',
  ])('%s is silent', (type) => {
    const e = { type, at: 0, seat: 0, by: 1, winner: null, meter: 1, missing: 1 } as never;
    expect(cuesFor(batch([e]))).toEqual([]);
  });
});

describe('chains (AC-3, AC-4, AC-5)', () => {
  it('your 3 card chain rises a semitone per link, 90 ms apart, then chain.3 with heavy', () => {
    const cues = one([played(0, [1, 2, 3])]);
    expect(cues.map((c) => [c.id, c.delayMs, c.rate, c.haptic])).toEqual([
      ['card.play', 0, chainRate(0), 'light'],
      ['card.play', CHAIN_STAGGER_MS, chainRate(1), undefined],
      ['card.play', 2 * CHAIN_STAGGER_MS, chainRate(2), undefined],
      ['chain.3', 2 * CHAIN_STAGGER_MS, 1, 'heavy'],
    ]);
    expect(cues.every((c) => c.gain === 1 && !c.bot)).toBe(true);
    expect(cues.slice(0, 3).every((c) => c.repeat)).toBe(true);
  });

  it('a bot chain plays the same at BOT_GAIN with no haptic', () => {
    const cues = one([played(2, [1, 2, 3])]);
    expect(ids(cues)).toEqual(['card.play', 'card.play', 'card.play', 'chain.3']);
    expect(cues.every((c) => c.gain === BOT_GAIN && c.bot && c.haptic === undefined)).toBe(true);
  });

  it('chain.2 carries medium for you', () => {
    const cues = one([played(0, [1, 2])]);
    expect(cues.at(-1)).toMatchObject({ id: 'chain.2', haptic: 'medium' });
  });

  it('chain.4 is a full gain big moment for any seat, and ducks', () => {
    const mine = one([played(0, [1, 2, 3, 4, 5])]).at(-1);
    const bot = one([played(1, [1, 2, 3, 4])]).at(-1);
    expect(mine).toMatchObject({ id: 'chain.4', gain: 1, ducks: true, haptic: 'success' });
    expect(bot).toMatchObject({ id: 'chain.4', gain: 1, bot: false, ducks: true });
    expect(bot?.haptic).toBeUndefined();
  });

  it('caps the pitch at an octave', () => {
    const cards = Array.from({ length: 15 }, (_, i) => i);
    const rates = one([played(0, cards)])
      .filter((c) => c.id === 'card.play')
      .map((c) => c.rate);
    expect(rates.at(-1)).toBe(2);
  });

  it('scales the link offsets when the batch is compressed', () => {
    const e = played(0, [1, 2, 3]);
    const half = cardsPlayedMs(3) / 2;
    const cues = sounds(cuesFor(batch([e], BASE, [half])));
    expect(cues[1]?.delayMs).toBeCloseTo(CHAIN_STAGGER_MS / 2);
  });

  it('a single card is one card.play and no stinger', () => {
    expect(ids(one([played(0, [7])]))).toEqual(['card.play']);
  });
});

describe('offsets (AC-3)', () => {
  it('each cue starts at the summed durations of the events before it', () => {
    const events: FilteredEvent[] = [
      played(1, [1]),
      ev({ type: 'directionReversed', at: 0, direction: -1 }),
      ev({ type: 'turnStarted', at: 0, seat: 0, turnCount: 2 }),
    ];
    const d = batchDurations(events);
    const cues = one(events);
    expect(cues.map((c) => [c.id, c.delayMs])).toEqual([
      ['card.play', 0],
      ['reverse', d[0]],
      ['turn.you', (d[0] ?? 0) + (d[1] ?? 0)],
    ]);
  });
});

describe('the Cue table rows', () => {
  it('dealt and startCardFlipped', () => {
    expect(ids(one([ev({ type: 'dealt', at: 0, handCounts: [7, 7] })]))).toEqual(['deal']);
    const flip = one([ev({ type: 'startCardFlipped', at: 0, card: 3, returned: 0 })]);
    expect(flip).toEqual([expect.objectContaining({ id: 'card.play', rate: 1, gain: 1 })]);
  });

  it('draws: one sound per card, your light haptic once per batch, bots sit back', () => {
    const draw = (seat: number) =>
      ev({ type: 'cardDrawn', at: 0, seat, card: seat === 0 ? 4 : null, reason: 'draw' });
    const mine = one([draw(0), draw(0)]);
    expect(mine.map((c) => [c.id, c.haptic])).toEqual([
      ['card.draw', 'light'],
      ['card.draw', undefined],
    ]);
    expect(one([draw(1)])[0]).toMatchObject({ gain: BOT_GAIN, bot: true });
  });

  it.each(['penalty', 'bomb', 'power', 'timeout'] as const)(
    '%s draws: one bot gain card.draw per seat per batch, no haptic',
    (reason) => {
      const d = (seat: number) => ev({ type: 'cardDrawn', at: 0, seat, card: null, reason });
      const cues = one([d(0), d(0), d(0), d(2), d(2)]);
      expect(cues).toHaveLength(2);
      expect(cues.every((c) => c.gain === BOT_GAIN && c.haptic === undefined)).toBe(true);
    },
  );

  it('blitzPenalty draws are silent', () => {
    const e = ev({ type: 'cardDrawn', at: 0, seat: 0, card: 1, reason: 'blitzPenalty' });
    expect(cuesFor(batch([e]))).toEqual([]);
  });

  it('colorChosen: you full, bot sits back', () => {
    expect(one([ev({ type: 'colorChosen', at: 0, seat: 0, color: 'a' })])[0]).toMatchObject({
      id: 'wild.color',
      gain: 1,
    });
    expect(one([ev({ type: 'colorChosen', at: 0, seat: 1, color: 'a' })])[0]?.gain).toBe(BOT_GAIN);
  });

  it('turnSkipped: a Block plays skip (light when it skips you); freeze and slam jumps are silent', () => {
    const skip = (seat: number, reason?: 'freeze') =>
      ev({ type: 'turnSkipped', at: 0, seat, ...(reason ? { reason } : {}) });
    expect(one([skip(0)])[0]).toMatchObject({ id: 'skip', gain: 1, haptic: 'light' });
    expect(one([skip(2)])[0]?.haptic).toBeUndefined();
    expect(one([skip(0, 'freeze')])).toEqual([]);
    const jumped = one([skip(1), ev({ type: 'slamWon', at: 0, seat: 2, card: 5 })]);
    expect(ids(jumped)).toEqual(['slam.win']);
  });

  it('turnStarted plays turn.you only for you', () => {
    expect(ids(one([ev({ type: 'turnStarted', at: 0, seat: 0, turnCount: 1 })]))).toEqual([
      'turn.you',
    ]);
    expect(one([ev({ type: 'turnStarted', at: 0, seat: 1, turnCount: 1 })])).toEqual([]);
  });

  it('pileReshuffled', () => {
    expect(ids(one([ev({ type: 'pileReshuffled', at: 0, count: 30 })]))).toEqual(['reshuffle']);
  });

  it('penaltyStacked: full and light when it targets you, else bot', () => {
    const s = (target: number) => ev({ type: 'penaltyStacked', at: 0, seat: 1, amount: 2, target });
    expect(one([s(0)])[0]).toMatchObject({ id: 'penalty.stack', gain: 1, haptic: 'light' });
    expect(one([s(2)])[0]).toMatchObject({ gain: BOT_GAIN, bot: true });
  });

  it('penaltyBounced: full when you are in it, medium when it lands on you', () => {
    const b = (from: number, to: number) =>
      ev({ type: 'penaltyBounced', at: 0, from, to, amount: 2 });
    expect(one([b(1, 0)])[0]).toMatchObject({ id: 'penalty.bounce', gain: 1, haptic: 'medium' });
    expect(one([b(0, 1)])[0]).toMatchObject({ gain: 1 });
    expect(one([b(0, 1)])[0]?.haptic).toBeUndefined();
    expect(one([b(1, 2)])[0]?.gain).toBe(BOT_GAIN);
  });

  it('penaltyTaken: warning for you, bot sits back', () => {
    const t = (seat: number) => ev({ type: 'penaltyTaken', at: 0, seat, amount: 2, drawn: 2 });
    expect(one([t(0)])[0]).toMatchObject({ id: 'penalty.hit', haptic: 'warning', gain: 1 });
    expect(one([t(1)])[0]).toMatchObject({ gain: BOT_GAIN });
    expect(one([t(1)])[0]?.haptic).toBeUndefined();
  });

  it('shieldDown', () => {
    const d = (seat: number) => ev({ type: 'shieldDown', at: 0, seat, reason: 'bounced' as const });
    expect(one([d(0)])[0]).toMatchObject({ id: 'shield.down', gain: 1 });
    expect(one([d(3)])[0]?.gain).toBe(BOT_GAIN);
  });

  it('blitzCalled: full for every seat, ducks, success for you', () => {
    expect(one([ev({ type: 'blitzCalled', at: 0, seat: 0 })])[0]).toMatchObject({
      id: 'blitz.call',
      gain: 1,
      ducks: true,
      haptic: 'success',
    });
    const bot = one([ev({ type: 'blitzCalled', at: 0, seat: 1 })])[0];
    expect(bot).toMatchObject({ gain: 1, ducks: true });
    expect(bot?.haptic).toBeUndefined();
  });

  it('blitzMissed: error for you, bot sits back', () => {
    const m = (seat: number) => ev({ type: 'blitzMissed', at: 0, seat, penalty: 2 });
    expect(one([m(0)])[0]).toMatchObject({ id: 'blitz.miss', haptic: 'error' });
    expect(one([m(1)])[0]).toMatchObject({ gain: BOT_GAIN });
  });

  it('powerArmed only for you', () => {
    expect(one([ev({ type: 'powerArmed', at: 0, seat: 0 })])[0]).toMatchObject({
      id: 'power.armed',
      haptic: 'medium',
    });
    expect(one([ev({ type: 'powerArmed', at: 0, seat: 1 })])).toEqual([]);
  });

  it.each(['freeze', 'wildfire', 'steal', 'shield'] as const)(
    'powerFired %s: full gain, ducks, heavy when it is yours or hits you',
    (powerId) => {
      const fire = (seat: number, target?: number) =>
        ev({
          type: 'powerFired',
          at: 0,
          seat,
          characterId: 'frostbyte' as const,
          powerId,
          ...(target === undefined ? {} : { target }),
        });
      expect(one([fire(0)])[0]).toMatchObject({
        id: `power.${powerId}`,
        gain: 1,
        ducks: true,
        haptic: 'heavy',
      });
      expect(one([fire(2, 0)])[0]?.haptic).toBe('heavy');
      expect(one([fire(2, 1)])[0]?.haptic).toBeUndefined();
    },
  );

  it('slamWindowOpened plays slam.ready only when you hold a twin', () => {
    const top = BASE.hand[0] ?? 0;
    const twin = Array.from({ length: CLASSIC_DECK_SIZE }, (_, i) => i).find(
      (id) =>
        id !== top &&
        cardOf(id).color !== null &&
        cardOf(id).color === cardOf(top).color &&
        cardOf(id).face === cardOf(top).face,
    );
    expect(twin).toBeDefined();
    const open = ev({
      type: 'slamWindowOpened',
      at: 0,
      target: twin ?? 0,
      opensAt: 0,
      closesAt: 900,
    });
    const withTwin: PlayerView = {
      ...BASE,
      slamWindow: { target: twin ?? 0, playedBy: 1, opensAt: 0, closesAt: 900, myClaim: null },
    };
    expect(one([open], withTwin)[0]).toMatchObject({ id: 'slam.ready', haptic: 'light' });
    expect(one([open], { ...withTwin, slamWindow: null })).toEqual([]);
  });

  it('slamWon: full and ducks for any seat, heavy only for you', () => {
    expect(one([ev({ type: 'slamWon', at: 0, seat: 0, card: 1 })])[0]).toMatchObject({
      id: 'slam.win',
      ducks: true,
      haptic: 'heavy',
    });
    const bot = one([ev({ type: 'slamWon', at: 0, seat: 1, card: 1 })])[0];
    expect(bot).toMatchObject({ gain: 1, ducks: true });
    expect(bot?.haptic).toBeUndefined();
  });

  it('heldMoveRejected: slam.thud only for you', () => {
    expect(one([ev({ type: 'heldMoveRejected', at: 0, seat: 0 })])[0]).toMatchObject({
      id: 'slam.thud',
      haptic: 'medium',
      ducks: true,
    });
    expect(one([ev({ type: 'heldMoveRejected', at: 0, seat: 1 })])).toEqual([]);
  });

  it('timeout: buzzer or kept for you, silent for bots', () => {
    const t = (seat: number, stage: 'choose' | 'drawnDecision') =>
      ev({ type: 'timeout', at: 0, seat, stage });
    expect(one([t(0, 'choose')])[0]).toMatchObject({ id: 'clock.buzzer', haptic: 'warning' });
    expect(one([t(0, 'drawnDecision')])[0]).toMatchObject({ id: 'clock.kept', haptic: 'light' });
    expect(one([t(1, 'choose')])).toEqual([]);
  });

  it('matchOver: win (a shared first counts) or lose, stops the fuse, ducks', () => {
    const over = (places: [number, number][]) =>
      ev({
        type: 'matchOver',
        at: 0,
        reason: 'out' as const,
        result: places.map(([seat, place]) => ({ seat, place, cardsLeft: 0, handPoints: 0 })),
        stats: [],
      });
    const win = cuesFor(
      batch([
        over([
          [0, 1],
          [1, 1],
        ]),
      ]),
    );
    expect(win[0]).toMatchObject({ kind: 'fuse', op: 'stop' });
    expect(sounds(win)[0]).toMatchObject({ id: 'match.win', haptic: 'success', ducks: true });
    expect(
      sounds(
        cuesFor(
          batch([
            over([
              [1, 1],
              [0, 2],
            ]),
          ]),
        ),
      )[0],
    ).toMatchObject({
      id: 'match.lose',
      haptic: 'warning',
    });
  });
});

describe('the bomb and its fuse loop (AC-8)', () => {
  it('bombLit plays bomb.lit and starts the fuse at the holder gain', () => {
    const mine = cuesFor(batch([ev({ type: 'bombLit', at: 0, holder: 0, fuseMs: 18_000 })]));
    expect(mine).toEqual([
      expect.objectContaining({ id: 'bomb.lit', haptic: 'medium', gain: 1 }),
      expect.objectContaining({ kind: 'fuse', op: 'start', gain: 1 }),
    ]);
    const bot = cuesFor(batch([ev({ type: 'bombLit', at: 0, holder: 2, fuseMs: 18_000 })]));
    expect(bot[1]).toMatchObject({ op: 'start', gain: BOT_GAIN });
  });

  it('bombPassed re-gains the fuse from the pass, not the final view', () => {
    const events: FilteredEvent[] = [
      ev({ type: 'bombPassed', at: 0, from: 1, to: 0 }),
      ev({ type: 'bombPassed', at: 0, from: 0, to: 2 }),
    ];
    const fuse = cuesFor(batch(events)).filter((c) => c.kind === 'fuse');
    expect(fuse.map((c) => c.gain)).toEqual([1, BOT_GAIN]);
    const passes = one(events);
    expect(passes[0]).toMatchObject({ id: 'bomb.pass', gain: 1, haptic: 'light' });
    expect(passes[1]).toMatchObject({ gain: 1 });
    expect(passes[1]?.haptic).toBeUndefined();
    expect(one([ev({ type: 'bombPassed', at: 0, from: 1, to: 2 })])[0]?.gain).toBe(BOT_GAIN);
  });

  it('bombExploded stops the fuse and blasts at full gain', () => {
    const cues = cuesFor(batch([ev({ type: 'bombExploded', at: 0, holder: 0 })]));
    expect(cues[0]).toMatchObject({ kind: 'fuse', op: 'stop' });
    expect(cues[1]).toMatchObject({ id: 'bomb.blast', gain: 1, ducks: true, haptic: 'heavy' });
    const bot = sounds(cuesFor(batch([ev({ type: 'bombExploded', at: 0, holder: 3 })])))[0];
    expect(bot).toMatchObject({ gain: 1 });
    expect(bot?.haptic).toBeUndefined();
  });
});
