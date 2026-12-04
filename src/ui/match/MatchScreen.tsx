/**
 * The match screen (spec 0004): the table in the 390 × 844 design space, centered inside the
 * safe area over the full bleed table background, with the HUD, the action row and the overlays
 * on top. Starts the runner once the table's timeline and the callouts have subscribed (child
 * effects run first). `JankMonitor` always runs (it drives the effects tier); its readout feeds
 * the pause overlay outside production.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { MatchRunner } from '@/match/runner';
import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { JankMonitor } from '@/render/effects/tier';
import { ACTION_ROW, KEEP, TABLE } from '@/render/table/layout';
import { Table } from '@/render/table/Table';
import { isProduction } from '@/services/variant';
import { useMatchStore } from '@/stores/matchStore';
import { BlitzMeter } from '@/ui/BlitzMeter';
import { Button } from '@/ui/Button';
import { PlayerChip } from '@/ui/PlayerChip';
import { space, useScale, useStore, useTheme } from '@/ui/theme';

import { BlitzButton } from './BlitzButton';
import { Callouts } from './Callouts';
import { ChainFeedback } from './ChainFeedback';
import { meterGlow } from './chainFx';
import { ColorPicker } from './ColorPicker';
import { ErrorPanel } from './ErrorPanel';
import { HudOverlay, HudUnderlay } from './Hud';
import { MatchEnd } from './MatchEnd';
import { matchJankStats, PauseButton, PauseOverlay } from './PauseOverlay';
import { ResultPanel } from './ResultPanel';
import { TurnBanner } from './TurnBanner';
import { useMatchLifecycle } from './useMatchLifecycle';

const KEEP_WIDTH = 104;
/** Your Blitz Meter sits beside BLITZ!, between it and your chip (spec 0007, AC-12). */
const METER_WIDTH = 96;
const onJankStats = isProduction ? undefined : matchJankStats.set;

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

  return (
    <>
      <View
        style={[styles.abs, { left: ACTION_ROW.side * scale, top: (ACTION_ROW.top + 16) * scale }]}
      >
        <PlayerChip
          name={name}
          cardCount={count}
          active={active}
          alert={alert}
          winner={winner}
          testID="player-chip-0"
        />
      </View>

      {canKeep && (
        <View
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
        <YourMeter />
        <BlitzButton runner={runner} />
      </View>
    </>
  );
}

/**
 * Your Blitz Meter (spec 0007, AC-12): Blitz only, read from your view. It fills with the
 * meter's own stagger on each `meterChanged` publish and pulses while full. No fire control yet.
 */
function YourMeter() {
  const scale = useScale();
  const blitz = useMatchStore((s) => s.mode === 'blitz');
  const value = useMatchStore((s) => s.view?.meter ?? 0);
  const max = useMatchStore((s) => s.view?.rules.meterMax ?? 0);
  const glowKey = useStore(meterGlow)[0] ?? 0;
  if (!blitz || max <= 0) return null;
  return (
    <View style={{ width: METER_WIDTH * scale }}>
      <BlitzMeter value={value} max={max} glowKey={glowKey} testID="blitz-meter" />
    </View>
  );
}

export function MatchScreen({ runner, onHome }: { runner: MatchRunner; onHome: () => void }) {
  const scale = useScale();
  const theme = useTheme();
  const fx = useEffects();
  /** The 4+ chain edge flash (spec 0007, AC-14): `ChainFeedback` drives it, the table draws it. */
  const edgeFlash = useSharedValue(0);

  useMatchLifecycle(runner, onHome);

  useEffect(() => {
    runner.start();
  }, [runner]);

  return (
    <View style={[styles.screen, { backgroundColor: theme.table.bg }]} testID="match-screen">
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} edgeFlash={edgeFlash} />
      <JankMonitor onStats={onJankStats} />
      <SafeAreaView style={styles.safe}>
        <View
          style={{ width: TABLE.width * scale, height: TABLE.height * scale }}
          testID="match-table"
        >
          <HudUnderlay />
          <Table runner={runner} />
          <HudOverlay />
          <ChainFeedback runner={runner} edgeFlash={edgeFlash} />
          <Callouts runner={runner} />
          <TurnBanner />
          <ActionRow runner={runner} />
          <MatchEnd />
          <PauseButton runner={runner} />
          <ColorPicker runner={runner} />
          <ResultPanel onRematch={() => runner.restart()} onHome={onHome} />
          <PauseOverlay runner={runner} onQuit={onHome} />
          <ErrorPanel onNewMatch={() => runner.restart()} onHome={onHome} />
        </View>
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
