/**
 * The match screen (spec 0004): the table in the 390 × 844 design space, centered inside the
 * safe area over the full bleed table background, with the HUD, the action row and the overlays
 * on top. Starts the runner once the table's timeline and the callouts have subscribed (child
 * effects run first). `JankMonitor` always runs (it drives the effects tier); its readout feeds
 * the pause overlay outside production.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { startFeedback } from '@/match/feedback/director';
import type { MatchRunner } from '@/match/runner';
import { BombBlast } from '@/render/effects/BombBlast';
import { BombFlight } from '@/render/effects/BombFlight';
import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { JankMonitor } from '@/render/effects/tier';
import { PowerFx } from '@/render/effects/PowerFx';
import { SlamFx } from '@/render/effects/SlamFx';
import { ACTION_ROW, HAND_EDGE, KEEP, TABLE } from '@/render/table/layout';
import { Table } from '@/render/table/Table';
import { isProduction } from '@/services/variant';
import { useMatchStore } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { PlayerChip } from '@/ui/PlayerChip';
import { IceCrust } from '@/ui/PowerStatus';
import { space, useScale, useTheme } from '@/ui/theme';
import { useSpotlightTarget } from '@/ui/tutorial/spotlightTargets';

import { BlitzButton } from './BlitzButton';
import { BombHeat } from './BombToken';
import { Callouts } from './Callouts';
import { ChainFeedback } from './ChainFeedback';
import { ColorPicker } from './ColorPicker';
import { ErrorPanel } from './ErrorPanel';
import { AimBar, FireControl, useAimGuard } from './FireControl';
import { HudOverlay, HudUnderlay } from './Hud';
import { MatchEnd } from './MatchEnd';
import { matchJankStats, PauseButton, PauseOverlay, type PauseVariant } from './PauseOverlay';
import { PowerBanner } from './PowerBanner';
import { ResultPanel } from './ResultPanel';
import { HandClock } from './ShotClock';
import { TurnBanner } from './TurnBanner';
import { useAdGate } from './useAdGate';
import { useMatchLifecycle } from './useMatchLifecycle';

const KEEP_WIDTH = 104;
/**
 * Your Blitz Meter sits beside BLITZ!, between it and your chip (spec 0007, AC-12). With your
 * character's emblem beside it (spec 0008, AC-12) it is a little narrower, so the row still fits.
 */
const METER_WIDTH = 72;
/** The aim bar's top, between the piles and the action row (spec 0008, AC-12). */
const AIM_BAR_TOP = KEEP.y - 40;
const onJankStats = isProduction ? undefined : matchJankStats.set;

/** Spec 0008 AC-15: when you are frozen, ice runs along your hand's top edge until the skip. */
function YourIce() {
  const scale = useScale();
  const frozen = useMatchStore((s) => s.view?.frozen ?? false);
  return (
    <View
      pointerEvents="none"
      style={[
        styles.abs,
        {
          left: HAND_EDGE.side * scale,
          right: HAND_EDGE.side * scale,
          top: HAND_EDGE.y * scale,
          height: HAND_EDGE.height * scale,
        },
      ]}
    >
      <IceCrust active={frozen} testID="your-ice" />
    </View>
  );
}

function ActionRow({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const name = useMatchStore((s) => s.seatMeta[0]?.name ?? 'You');
  const count = useMatchStore((s) => s.view?.hand.length ?? 0);
  const active = useMatchStore((s) => s.view?.current === 0 && s.status !== 'over');
  const alert = useMatchStore(
    (s) => s.status !== 'over' && s.view?.current === 0 && s.view.penalty !== null,
  );
  const winner = useMatchStore((s) => s.status === 'over' && (s.result?.youWon ?? false));
  const canKeep = useMatchStore((s) => s.hints?.canKeep ?? false);
  const frozen = useMatchStore((s) => s.view?.frozen ?? false);
  const shielded = useMatchStore((s) => s.view?.shielded ?? false);
  const bomb = useMatchStore((s) =>
    s.status !== 'over' && s.view?.bomb?.holder === 0 ? s.view.bomb : null,
  );
  // Spec 0013 AC-8: your chip carries your shot clock.
  const { setNode: chipRef, onLayout: chipLayout } = useSpotlightTarget('shot-clock:0');
  const { setNode: keepRef, onLayout: keepLayout } = useSpotlightTarget('keep-button');

  return (
    <>
      <View
        ref={chipRef}
        onLayout={chipLayout}
        collapsable={false}
        style={[styles.abs, { left: ACTION_ROW.side * scale, top: (ACTION_ROW.top + 16) * scale }]}
      >
        <PlayerChip
          name={name}
          cardCount={count}
          active={active}
          alert={alert}
          winner={winner}
          frozen={frozen}
          shielded={shielded}
          statusOnChip={false}
          clock={active}
          bomb={bomb}
          testID="player-chip-0"
        />
      </View>

      {canKeep && (
        <View
          ref={keepRef}
          onLayout={keepLayout}
          collapsable={false}
          style={[
            styles.abs,
            {
              left: (KEEP.x - KEEP_WIDTH / 2) * scale,
              top: (KEEP.y - 24) * scale,
              width: KEEP_WIDTH * scale,
            },
          ]}
        >
          <Button
            variant="secondary"
            label="Keep"
            testID="keep-button"
            onPress={() => runner.keep(performance.now())}
          />
        </View>
      )}

      <View
        style={[
          styles.abs,
          styles.row,
          { right: ACTION_ROW.side * scale, top: ACTION_ROW.top * scale, gap: space[3] * scale },
        ]}
      >
        <FireControl runner={runner} meterWidth={METER_WIDTH} />
        <BlitzButton runner={runner} />
      </View>

      <View
        style={[styles.abs, { left: 0, right: 0, top: AIM_BAR_TOP * scale }]}
        pointerEvents="box-none"
      >
        <AimBar runner={runner} />
      </View>
    </>
  );
}

export interface MatchScreenProps {
  runner: MatchRunner;
  onHome: () => void;
  /**
   * Spec 0013 AC-12: a tutorial drill's end never shows the result panel or the win burst (the
   * drill done card shows instead).
   */
  hideResult?: boolean;
  /** Spec 0013 AC-14: the pause overlay's variant (the tutorial's has Leave, no Restart). */
  pauseVariant?: PauseVariant;
  /** The tutorial pause overlay's Skip tutorial (first run only). */
  onSkipTutorial?: () => void;
  /** Spec 0013 AC-18: the tutorial error panel's Skip this drill. */
  onSkipDrill?: () => void;
}

export function MatchScreen({
  runner,
  onHome,
  hideResult = false,
  pauseVariant = 'match',
  onSkipTutorial,
  onSkipDrill,
}: MatchScreenProps) {
  const scale = useScale();
  const theme = useTheme();
  const fx = useEffects();
  /** The 4+ chain edge flash (spec 0007, AC-14): `ChainFeedback` drives it, the table draws it. */
  const edgeFlash = useSharedValue(0);
  /** The bomb blast's table shake (spec 0011 AC-14), in design units: `BombBlast` drives it. */
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() * scale }] }));

  useMatchLifecycle(runner, onHome);
  useAimGuard();
  // Spec 0018 AC-4: only the result panel's two exits can play a between match ad.
  const adGate = useAdGate();

  // Spec 0012 AC-3: sound and haptics subscribe before the runner starts, so they hear `dealt`.
  useEffect(() => startFeedback(runner), [runner]);

  useEffect(() => {
    runner.start();
  }, [runner]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.table.bg }]} testID="match-screen">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} edgeFlash={edgeFlash} />
      <JankMonitor onStats={onJankStats} />
      <SafeAreaView style={styles.safe}>
        <Animated.View
          style={[{ width: TABLE.width * scale, height: TABLE.height * scale }, shakeStyle]}
          testID="match-table"
        >
          <HudUnderlay />
          {/* Spec 0011 AC-12: behind your cards. */}
          <BombHeat runner={runner} />
          <SlamFx runner={runner} />
          <Table runner={runner} />
          <YourIce />
          <HudOverlay />
          <HandClock />
          <ChainFeedback runner={runner} edgeFlash={edgeFlash} />
          <Callouts runner={runner} />
          <PowerFx runner={runner} />
          <PowerBanner runner={runner} />
          <TurnBanner />
          <ActionRow runner={runner} />
          {/* Spec 0011 AC-10, AC-14: above the chips, so the token lands on them. */}
          <BombFlight runner={runner} />
          <BombBlast runner={runner} shake={shake} />
          {!hideResult && <MatchEnd />}
          <PauseButton runner={runner} />
          <ColorPicker runner={runner} />
          {!hideResult && (
            <ResultPanel
              onRematch={() => adGate('rematch', () => runner.restart())}
              onHome={() => adGate('home', onHome)}
            />
          )}
          <PauseOverlay
            runner={runner}
            onQuit={onHome}
            variant={pauseVariant}
            onSkipTutorial={onSkipTutorial}
          />
          <ErrorPanel
            onNewMatch={() => runner.restart()}
            onHome={onHome}
            onSkipDrill={onSkipDrill}
          />
        </Animated.View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
