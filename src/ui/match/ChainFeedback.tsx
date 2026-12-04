/**
 * Escalating chain feedback (spec 0007, AC-14), beside the callouts `Callouts` shows. When a
 * chain's last card leaves the hand, the seat's meter plays one beat of its full pulse (every
 * tier), 3 cards throw a particle spark from the discard, and 4 or more throw the largest burst
 * and flash the table's edge Hot Magenta. An opponent's sparks are `chain.opponentScale` of
 * yours. Reduce Motion zeroes the particle budget and skips the flash, so only the callout's
 * short fade and the meter beat remain. Sparks and the flash run on the UI thread; only their
 * start crosses from JS, at move speed.
 */
import { useEffect, useRef, useState } from 'react';
import { withSequence, withTiming, type SharedValue } from 'react-native-reanimated';

import type { MatchRunner } from '@/match/runner';
import { useEffects } from '@/render/effects/effects';
import { BURST_LIFE_S, BURST_MAX, ParticleBurst } from '@/render/effects/WinBurst';
import { PILES } from '@/render/table/layout';
import { chain, useMotion, useScale } from '@/ui/theme';

import { bumpMeterGlow, chainHitsFor, chainParticles } from './chainFx';

interface Spark {
  key: number;
  count: number;
}

export function ChainFeedback({
  runner,
  edgeFlash,
}: {
  runner: MatchRunner;
  edgeFlash: SharedValue<number>;
}) {
  const scale = useScale();
  const motion = useMotion();
  const fx = useEffects();
  const [sparks, setSparks] = useState<Spark[]>([]);
  // Read at the moment a chain lands, so a tier drop mid match applies to the next chain.
  const live = useRef({ motion, budget: fx.particleBudget });
  useEffect(() => {
    live.current = { motion, budget: fx.particleBudget };
  }, [motion, fx.particleBudget]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const generation = useRef(-1);
  const nextKey = useRef(0);

  useEffect(() => {
    const pending = timers.current;
    const later = (ms: number, fn: () => void) => {
      const handle = setTimeout(() => {
        pending.delete(handle);
        fn();
      }, ms);
      pending.add(handle);
    };

    const unsubscribe = runner.subscribe((batch) => {
      if (batch.generation !== generation.current) {
        generation.current = batch.generation;
        for (const handle of pending) clearTimeout(handle);
        pending.clear();
        setSparks([]);
        edgeFlash.set(0);
      }
      for (const hit of chainHitsFor(batch)) {
        later(hit.delayMs, () => {
          const { motion: m, budget } = live.current;
          bumpMeterGlow(hit.seat);
          const count = chainParticles(hit.tier, hit.seat, Math.min(BURST_MAX, budget));
          if (count > 0) {
            const key = ++nextKey.current;
            setSparks((list) => [...list, { key, count }]);
            later(BURST_LIFE_S * 1000, () =>
              setSparks((list) => list.filter((s) => s.key !== key)),
            );
          }
          if (hit.tier === 2 && !m.reduced) {
            const half = { ...m.timing('instant'), duration: chain.edgeFlashMs / 2 };
            edgeFlash.set(withSequence(withTiming(chain.edgeFlashPeak, half), withTiming(0, half)));
          }
        });
      }
    });

    return () => {
      unsubscribe();
      for (const handle of pending) clearTimeout(handle);
      pending.clear();
    };
  }, [runner, edgeFlash]);

  return (
    <>
      {sparks.map((s) => (
        <ParticleBurst
          key={s.key}
          count={s.count}
          x={PILES.discard.x * scale}
          y={PILES.discard.y * scale}
          scale={scale}
        />
      ))}
    </>
  );
}
