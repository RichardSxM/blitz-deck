/**
 * The result panel (spec 0004, AC-13, `result-panel`): every seat's place, name and cards left,
 * your stats (plus "Longest chain" in Blitz, spec 0007 AC-17, "Timeouts" when you had any,
 * spec 0010 AC-14, and "Blasts" when a bomb blew on you, spec 0011 AC-15), the match time and
 * turn count,
 * what the match earned (spec 0015 AC-8), the reward ad offer (spec 0018 AC-6), Rematch and
 * Home, and the Remove ads link when leaving would play an ad (spec 0018 AC-11). It rises over the table
 * about 1.5 s after the match ends (the runner opens the `result` overlay). It scrolls when it
 * is taller than the screen.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { interstitialWouldShow, showRewarded, useRewardedReady } from '@/services/ads';
import { track } from '@/services/analytics';
import { buyRemoveAds, productLoaded } from '@/services/purchases';
import { claimBonus, useMatchStore, type ResultSummary } from '@/stores/matchStore';
import { profileStore, type AwardResult } from '@/stores/profileStore';
import { purchaseStore, usePurchaseRecord } from '@/stores/purchaseStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { playPressCue } from '@/ui/pressCue';
import { AwardBlock } from '@/ui/progress/AwardBlock';
import {
  animateTo,
  color,
  names,
  powerWords,
  size,
  slamWords,
  space,
  useMotion,
  useScale,
  useTheme,
} from '@/ui/theme';

const RISE = 48;

/** `m:ss` of active match time. */
export function formatMatchTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ordinal(place: number): string {
  const tens = place % 100;
  const ones = place % 10;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][ones] ?? 'th');
  return `${place}${suffix}`;
}

export function resultHeading(result: ResultSummary): string {
  if (result.reason !== 'out') return "Time's up";
  if (result.youWon) return 'You win!';
  const winner = result.rows.find((r) => r.place === 1);
  return winner ? `${winner.name} wins` : 'Match over';
}

/** Spec 0018 AC-6: the reward ad offer's label. */
export function doubleXpLabel(total: number): string {
  return `Watch an ad: double XP, +${total}`;
}

export const REMOVE_ADS_LINK = 'Remove ads';

/**
 * Spec 0018 AC-6: the reward ad. The bonus is granted on the SDK's earned event (never on close),
 * at most once per result, from the award that was on screen at the tap.
 */
function grantBonus(award: AwardResult): void {
  const combined = profileStore.getState().awardBonus(award);
  if (!combined) return;
  claimBonus(combined);
  track({ name: 'ad_reward_earned', props: { xp: award.total } });
}

function cards(n: number): string {
  return `${n} ${n === 1 ? 'card' : 'cards'}`;
}

export function ResultPanel({ onRematch, onHome }: { onRematch: () => void; onHome: () => void }) {
  const open = useMatchStore((s) => s.overlay === 'result');
  const result = useMatchStore((s) => s.result);
  if (!open || !result) return null;
  return <ResultBody result={result} onRematch={onRematch} onHome={onHome} />;
}

function ResultBody({
  result,
  onRematch,
  onHome,
}: {
  result: ResultSummary;
  onRematch: () => void;
  onHome: () => void;
}) {
  const scale = useScale();
  const theme = useTheme();
  const motion = useMotion();
  const rise = useSharedValue(RISE);
  const fade = useSharedValue(0);

  useEffect(() => {
    rise.set(animateTo(0, motion.spring('gentle')));
    fade.set(withTiming(1, motion.timing('base')));
  }, [motion, rise, fade]);

  const style = useAnimatedStyle(() => ({
    opacity: fade.get(),
    transform: [{ translateY: rise.get() * scale }],
  }));

  const rows = [...result.rows].sort((a, b) => a.place - b.place || a.seat - b.seat);
  const accent = result.youWon ? color.ui.success : color.ui.ink;

  // Spec 0018 AC-6: the offer is either there or not, never disabled or loading.
  const rewardedReady = useRewardedReady();
  const award = result.award;
  const offerBonus = award !== null && award.total > 0 && !result.bonusClaimed && rewardedReady;
  const watching = useRef(false);
  const watchAd = () => {
    if (watching.current || !award) return;
    watching.current = true;
    void showRewarded(() => grantBonus(award)).finally(() => {
      watching.current = false;
    });
  };

  // Spec 0018 AC-11: read once at mount, so it never flickers; it hides at once on Remove ads.
  const [removeAdsSlot] = useState(
    () => interstitialWouldShow() && productLoaded() && !purchaseStore.getState().adsRemoved,
  );
  const adsRemoved = usePurchaseRecord((s) => s.adsRemoved);

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.table.vignette }]}
    >
      <Animated.View
        style={[{ width: '100%', maxHeight: '100%', paddingHorizontal: space[5] * scale }, style]}
      >
        <ScrollView
          style={styles.shrink}
          contentContainerStyle={{ paddingVertical: space[5] * scale }}
          showsVerticalScrollIndicator={false}
          testID="result-scroll"
        >
          <Panel testID="result-panel">
            <GameText
              variant="title"
              align="center"
              color={accent}
              glow={{ color: accent, radius: 10 }}
              accessibilityRole="header"
            >
              {resultHeading(result)}
            </GameText>

            <View style={{ gap: space[2] * scale }}>
              {rows.map((row) => (
                <View
                  key={row.seat}
                  accessible
                  accessibilityLabel={`${ordinal(row.place)}, ${row.name}, ${cards(row.cardsLeft)} left`}
                  testID={`result-row-${row.seat}`}
                  style={[
                    styles.row,
                    {
                      gap: space[3] * scale,
                      paddingVertical: space[2] * scale,
                      paddingHorizontal: space[3] * scale,
                      borderRadius: space[3] * scale,
                      backgroundColor: row.seat === 0 ? color.ui.cardBody : undefined,
                    },
                  ]}
                >
                  <GameText variant="heading" family="display" style={{ minWidth: 48 * scale }}>
                    {ordinal(row.place)}
                  </GameText>
                  <GameText variant="body" numberOfLines={1} style={styles.grow}>
                    {row.name}
                  </GameText>
                  <GameText variant="label" family="ui" tabular color={color.ui.inkDim}>
                    {cards(row.cardsLeft)} left
                  </GameText>
                </View>
              ))}
            </View>

            <View style={[styles.stats, { gap: space[2] * scale }]}>
              <Stat label="Cards played" value={String(result.you.cardsPlayed)} />
              <Stat label="Penalties passed" value={String(result.you.stacksPassed)} />
              <Stat label="BLITZ! misses" value={String(result.you.blitzMisses)} />
              {result.longestChain !== null && (
                <Stat
                  label="Longest chain"
                  value={String(result.longestChain)}
                  testID="result-longest-chain"
                />
              )}
              {result.powersFired !== null && (
                <Stat
                  label={powerWords.powersFired}
                  value={String(result.powersFired)}
                  testID="result-powers-fired"
                />
              )}
              {result.slams !== null && (
                <Stat label={slamWords.slams} value={String(result.slams)} testID="result-slams" />
              )}
              {result.timeouts !== null && result.timeouts > 0 && (
                <Stat
                  label={names.clock.timeouts}
                  value={String(result.timeouts)}
                  testID="result-timeouts"
                />
              )}
              {result.blasts !== null && result.blasts > 0 && (
                <Stat
                  label={names.bomb.blasts}
                  value={String(result.blasts)}
                  testID="result-blasts"
                />
              )}
              <Stat label="Time" value={formatMatchTime(result.matchTimeMs)} />
              <Stat label="Turns" value={String(result.turnCount)} />
            </View>

            {award && (
              // A claimed bonus remounts the block in appended mode (spec 0018 AC-6).
              <AwardBlock
                key={result.bonusClaimed ? 'bonus' : 'match'}
                award={award}
                appended={result.bonusClaimed}
              />
            )}

            {offerBonus && (
              <Button
                variant="secondary"
                label={doubleXpLabel(award.total)}
                testID="result-double-xp"
                onPress={watchAd}
              />
            )}

            <View style={{ gap: space[3] * scale }}>
              <Button
                variant="primary"
                label="Rematch"
                testID="rematch-button"
                onPress={onRematch}
              />
              <Button variant="secondary" label="Home" testID="home-button" onPress={onHome} />
            </View>

            {removeAdsSlot && (
              // Below the buttons, in a slot kept even after it hides, so nothing ever moves.
              <View style={[styles.center, { minHeight: size.hit.min * scale }]}>
                {!adsRemoved && (
                  <Pressable
                    testID="result-remove-ads"
                    accessibilityRole="button"
                    accessibilityLabel={REMOVE_ADS_LINK}
                    hitSlop={space[2] * scale}
                    onPress={() => {
                      playPressCue('tap');
                      void buyRemoveAds('results');
                    }}
                  >
                    <GameText variant="caption" color={color.ui.inkDim} style={styles.link}>
                      {REMOVE_ADS_LINK}
                    </GameText>
                  </Pressable>
                )}
              </View>
            )}
          </Panel>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function Stat({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const scale = useScale();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}
      style={[styles.stat, { paddingHorizontal: space[2] * scale }]}
    >
      <GameText variant="heading" family="ui" tabular align="center">
        {value}
      </GameText>
      <GameText variant="caption" color={color.ui.inkDim} align="center">
        {label}
      </GameText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  stat: { alignItems: 'center', minWidth: '30%' },
  shrink: { flexGrow: 0 },
  link: { textDecorationLine: 'underline' },
});
