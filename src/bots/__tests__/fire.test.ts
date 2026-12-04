// Spec 0008 AC-19, AC-20: the bot fire step. Candidates come in the fixed order, score by the
// AC-20 terms, fire at `fireAt` or more, keep the turn on a hold, and draw nothing from the
// stream when the power cannot fire.

import { cardOf, CHARACTERS, legalPlays, nextFloat, seedRng, view } from '../../engine';
import type { CardId, CharacterId, MatchState, PlayerView, RngState } from '../../engine';
import { act, craft, num } from '../../engine/__tests__/support/fixtures';
import type { CraftOptions } from '../../engine/__tests__/support/fixtures';
import { fireCandidates, makeBotPolicy, policyWithSkill, scoreFireCandidates } from '../policy';
import { SKILLS, STYLES } from '../tuning';
import type { SkillDials } from '../types';

const A1 = num('a', 1);
const A3 = num('a', 3);
const A9 = num('a', 9);
const B4 = num('b', 4);
const C6 = num('c', 6);
const SKIP_A = act('a', 'skip');
const filler = (n: number): CardId[] => Array.from({ length: n }, (_, i) => num('d', (i % 9) + 1));

const SURE: SkillDials = { ...SKILLS.normal, slip: 0 };

interface Table {
  mine: CardId[];
  /** Your character (seat 1); rivals take the others in roster order. */
  you: CharacterId;
  /** Rival meters by seat (yours is always full). */
  meters?: number[];
  /** Hand counts by seat (yours comes from `mine`). */
  counts?: number[];
  craft?: Partial<CraftOptions>;
  edit?: (s: MatchState) => void;
}

/** Seat 1 to move in `choose` on a crafted 4 seat Blitz table, with a full meter. */
function blitzView(t: Table): PlayerView {
  const seat = 1;
  const counts = t.counts ?? [7, 7, 7, 7];
  const hands = counts.map((n, i) => (i === seat ? t.mine : filler(n)));
  const state = craft({
    hands,
    discard: [A1],
    activeColor: 'a',
    current: seat,
    rules: { twists: { meter: true } },
    ...t.craft,
  });
  const rest = (Object.keys(CHARACTERS) as CharacterId[]).filter((c) => c !== t.you);
  state.seats.forEach((s, i) => {
    s.characterId = i === seat ? t.you : (rest[i < seat ? i : i - 1] as CharacterId);
    s.meter = i === seat ? state.rules.meterMax : (t.meters?.[i] ?? 0);
  });
  t.edit?.(state);
  return view(state, seat);
}

/** A copy of a stream's position: the next float it would give. */
const peek = (rng: RngState): number => nextFloat([...rng] as RngState);

describe('fire candidates (AC-19)', () => {
  it('lists one Freeze per valid target in seat order', () => {
    const v = blitzView({ mine: [B4, C6, A9], you: 'frostbyte' });
    expect(legalPlays(v).powerTargets).toEqual([0, 2, 3]);
    expect(fireCandidates(v)).toEqual([
      { args: { target: 0 } },
      { args: { target: 2 } },
      { args: { target: 3 } },
    ]);
  });

  it('lists each 1 card burn in hand order, then each pair, within the limit', () => {
    const v = blitzView({ mine: [A3, B4, A9, SKIP_A, C6], you: 'ember' });
    expect(fireCandidates(v).map((c) => c.args)).toEqual([
      { cards: [A3] },
      { cards: [A9] },
      { cards: [SKIP_A] },
      { cards: [A3, A9] },
      { cards: [A3, SKIP_A] },
      { cards: [A9, SKIP_A] },
    ]);
    // A 3 card hand may burn only 1.
    const small = blitzView({ mine: [A3, A9, B4], you: 'ember' });
    expect(fireCandidates(small).map((c) => c.args)).toEqual([{ cards: [A3] }, { cards: [A9] }]);
  });

  it('lists one Shield, and nothing when the power cannot fire', () => {
    expect(fireCandidates(blitzView({ mine: [B4, C6, A9], you: 'aegis' }))).toEqual([
      { args: undefined },
    ]);
    const empty = blitzView({
      mine: [B4, C6, A9],
      you: 'aegis',
      edit: (s) => {
        (s.seats[1] as { meter: number }).meter = 0;
      },
    });
    expect(fireCandidates(empty)).toEqual([]);
  });
});

describe('fire scoring (AC-20)', () => {
  it('scores Freeze by the target hand and the next seat', () => {
    const v = blitzView({ mine: [B4, C6, A9], you: 'frostbyte', counts: [2, 3, 7, 9] });
    const s = STYLES.aggressive;
    expect(scoreFireCandidates('volt', v)).toEqual([
      s.freezeThreat * 6,
      s.freezeThreat * 1 + s.freezeNext,
      0,
    ]);
  });

  it('scores Steal by the target meter, more when it is full', () => {
    const v = blitzView({ mine: [B4, C6, A9], you: 'glitch', meters: [2, 0, 6, 5] });
    const max = v.rules.meterMax;
    const s = STYLES.cautious;
    const scores = scoreFireCandidates('nova', v);
    const targets = legalPlays(v).powerTargets;
    targets.forEach((t, i) => {
      const meter = v.seats[t]?.meter ?? 0;
      expect(scores[i]).toBe(s.stealPerCell * meter + (meter >= max ? s.stealArmed : 0));
    });
  });

  it('scores Wildfire by cards and points', () => {
    const v = blitzView({ mine: [A3, SKIP_A, B4, C6], you: 'ember' });
    const s = STYLES.cautious;
    const [p3, pSkip] = [cardOf(A3).points, cardOf(SKIP_A).points];
    expect(scoreFireCandidates('nova', v)).toEqual([
      s.burnPerCard + s.burnPoints * p3,
      s.burnPerCard + s.burnPoints * pSkip,
      s.burnPerCard * 2 + s.burnPoints * (p3 + pSkip),
    ]);
  });

  it('scores Shield by the stack aimed at you, else by armed Freeze and Steal rivals', () => {
    const s = STYLES.cautious;
    const stack = blitzView({ mine: [B4, C6, A9], you: 'aegis', craft: { penalty: 4 } });
    expect(scoreFireCandidates('nova', stack)).toEqual([s.shieldStack * 4]);
    // Rivals: seat 0 Frostbyte, seat 2 Ember, seat 3 Glitch. Ember never counts.
    const threats = blitzView({ mine: [B4, C6, A9], you: 'aegis', meters: [3, 0, 6, 2] });
    expect(scoreFireCandidates('nova', threats)).toEqual([s.shieldThreat * 1]);
  });
});

describe('the decision (AC-19)', () => {
  it('fires the best candidate at fireAt or more, and holds below it', () => {
    // Volt (fireAt 1) freezes the 2 card seat; Nova (fireAt 4) holds a Shield worth 0.
    const freeze = blitzView({ mine: [B4, C6, A9], you: 'frostbyte', counts: [2, 3, 7, 9] });
    expect(policyWithSkill('volt', SURE)(freeze, seedRng(1))).toEqual({
      type: 'firePower',
      seat: 1,
      args: { target: 0 },
    });
    const calm = blitzView({ mine: [B4, C6, A9], you: 'aegis' });
    expect(policyWithSkill('nova', SURE)(calm, seedRng(1))?.type).not.toBe('firePower');
  });

  it('a hold goes on to the normal choose decision with its usual rolls', () => {
    const calm = blitzView({ mine: [B4, C6, A9], you: 'aegis' });
    const blank = blitzView({
      mine: [B4, C6, A9],
      you: 'aegis',
      edit: (s) => {
        (s.seats[1] as { meter: number }).meter = 0;
      },
    });
    // The hold costs exactly the slip roll; the rest matches a table with no power to fire.
    const held = seedRng(5);
    nextFloat(held);
    expect(policyWithSkill('nova', SURE)(calm, seedRng(5))).toEqual(
      policyWithSkill('nova', SURE)(blank, held),
    );
  });

  it('draws nothing from the stream when the power cannot fire', () => {
    const blocked = blitzView({
      mine: [B4, C6, A9],
      you: 'frostbyte',
      edit: (s) => s.seats.forEach((seat, i) => i !== 1 && (seat.shield = 2)),
    });
    expect(legalPlays(blocked).canFirePower).toBe(false);
    const a = seedRng(9);
    const b = seedRng(9);
    const out = makeBotPolicy('volt', 'normal')(blocked, a);
    // Same move and same stream position as the plain policy with no character.
    const plain = blitzView({
      mine: [B4, C6, A9],
      you: 'frostbyte',
      edit: (s) => s.seats.forEach((seat) => (seat.characterId = null)),
    });
    expect(makeBotPolicy('volt', 'normal')(plain, b)).toEqual(out);
    expect(peek(a)).toBe(peek(b));
  });

  it('under powerAim random, keeps the fire but re-aims at a uniform random candidate', () => {
    const v = blitzView({ mine: [B4, C6, A9], you: 'frostbyte', counts: [2, 3, 7, 9] });
    const easy: SkillDials = { ...SKILLS.easy, slip: 0 };
    const targets = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) {
      const move = policyWithSkill('volt', easy)(v, seedRng(seed));
      expect(move?.type).toBe('firePower');
      if (move?.type === 'firePower' && move.args && 'target' in move.args) {
        targets.add(move.args.target);
      }
    }
    expect([...targets].sort()).toEqual([0, 2, 3]);
  });

  it('a slip picks uniformly among the candidates and hold', () => {
    const v = blitzView({ mine: [B4, C6, A9], you: 'frostbyte', counts: [2, 3, 7, 9] });
    const always: SkillDials = { ...SKILLS.normal, slip: 1 };
    const seen = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) {
      const move = policyWithSkill('volt', always)(v, seedRng(seed));
      seen.add(
        move?.type === 'firePower' && move.args && 'target' in move.args
          ? `t${move.args.target}`
          : 'hold',
      );
    }
    expect([...seen].sort()).toEqual(['hold', 't0', 't2', 't3']);
  });
});
