/**
 * Pause (spec 0004, AC-12, AC-15, AC-17): the top left pause button and the pause overlay. The
 * overlay stays until you tap Resume. It names the table, for example "Blitz · Hard · 4 players"
 * (spec 0005, AC-2; spec 0007, AC-5). Restart and Quit each ask once to confirm. Outside the
 * production variant it also holds the dev peek toggle and the jank readout.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { MatchRunner } from '@/match/runner';
import type { JankStats } from '@/render/effects/tier';
import { PAUSE } from '@/render/table/layout';
import { isProduction } from '@/services/variant';
import { useMatchStore, type Difficulty, type MatchMode } from '@/stores/matchStore';
import { Button } from '@/ui/Button';
import { difficultyLabel } from '@/ui/difficulty';
import { JankMeter } from '@/ui/gallery/JankMeter';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { Panel } from '@/ui/Panel';
import { color, createStore, space, useScale, useStore, useTheme } from '@/ui/theme';

/** The match's jank summary, written once per 120 frame window (dev variants only). */
export const matchJankStats = createStore<JankStats | null>(null);

export function PauseButton({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const shown = useMatchStore(
    (s) => s.overlay !== 'pause' && (s.status === 'playing' || s.status === 'dealing'),
  );
  if (!shown) return null;
  return (
    <View style={[styles.abs, { left: PAUSE.x * scale, top: PAUSE.y * scale }]}>
      <Button
        variant="icon"
        icon={<Icon name="Pause" size={22} />}
        accessibilityLabel="Pause"
        testID="pause-button"
        onPress={() => runner.pause('button')}
      />
    </View>
  );
}

type Confirm = 'restart' | 'quit' | null;

const CONFIRM_TEXT = {
  restart: { question: 'Restart this match? You get a new deal.', action: 'Restart' },
  quit: { question: 'Quit this match? It will not be saved.', action: 'Quit' },
} as const;

const MODE_WORD: Record<MatchMode, string> = { classic: 'Classic', blitz: 'Blitz' };

/** "Blitz · Hard · 4 players": the mode, the difficulty's word and the seat count. */
export function tableLine(mode: MatchMode, difficulty: Difficulty, players: number): string {
  return `${MODE_WORD[mode]} · ${difficultyLabel(difficulty)} · ${players} players`;
}

function TableLine() {
  const line = useMatchStore((s) => tableLine(s.mode, s.difficulty, s.seatMeta.length));
  return (
    <GameText variant="caption" color={color.ui.inkDim} testID="pause-table-line">
      {line}
    </GameText>
  );
}

function DevTools({ runner }: { runner: MatchRunner }) {
  const scale = useScale();
  const peeking = useMatchStore((s) => s.peek !== null);
  const stats = useStore(matchJankStats);
  return (
    <View testID="pause-dev-tools" style={{ gap: space[2] * scale }}>
      <GameText variant="caption" color={color.ui.inkDim}>
        Dev tools (not in the store build)
      </GameText>
      <Button
        variant="secondary"
        label={peeking ? 'Hide bot hands' : 'Show bot hands'}
        selected={peeking}
        testID="peek-toggle"
        onPress={() => runner.setPeek(!peeking)}
      />
      <JankMeter stats={stats} />
    </View>
  );
}

export type PauseVariant = 'match' | 'tutorial';

export interface PauseOverlayProps {
  runner: MatchRunner;
  /** Quit in a match; Leave in the tutorial. */
  onQuit: () => void;
  /**
   * Spec 0013 AC-14: the tutorial variant shows Resume, Skip tutorial (first run only, when
   * `onSkipTutorial` is set) and Leave, with no Restart, table line or dev tools.
   */
  variant?: PauseVariant;
  onSkipTutorial?: () => void;
}

export function PauseOverlay(props: PauseOverlayProps) {
  const open = useMatchStore((s) => s.overlay === 'pause');
  if (!open) return null;
  return <PauseBody {...props} />;
}

function PauseBody({ runner, onQuit, variant = 'match', onSkipTutorial }: PauseOverlayProps) {
  const scale = useScale();
  const theme = useTheme();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const tutorial = variant === 'tutorial';

  return (
    <View
      testID="pause-overlay"
      style={[
        StyleSheet.absoluteFill,
        styles.center,
        { backgroundColor: theme.table.vignette, paddingHorizontal: space[5] * scale },
      ]}
    >
      <View style={styles.full}>
        <Panel title="Paused" testID="pause-panel">
          {!tutorial && (
            <View style={{ marginBottom: space[3] * scale }}>
              <TableLine />
            </View>
          )}
          {tutorial ? (
            <View style={{ gap: space[3] * scale }}>
              <Button
                variant="primary"
                label="Resume"
                testID="resume-button"
                onPress={() => runner.resume()}
              />
              {onSkipTutorial && (
                <Button
                  variant="secondary"
                  label="Skip tutorial"
                  testID="pause-skip-tutorial"
                  onPress={onSkipTutorial}
                />
              )}
              <Button variant="secondary" label="Leave" testID="tutorial-leave" onPress={onQuit} />
            </View>
          ) : confirm === null ? (
            <View style={{ gap: space[3] * scale }}>
              <Button
                variant="primary"
                label="Resume"
                testID="resume-button"
                onPress={() => runner.resume()}
              />
              <Button
                variant="secondary"
                label="Restart"
                testID="restart-button"
                onPress={() => setConfirm('restart')}
              />
              <Button
                variant="secondary"
                label="Quit"
                testID="quit-button"
                onPress={() => setConfirm('quit')}
              />
            </View>
          ) : (
            <View style={{ gap: space[3] * scale }} testID={`confirm-${confirm}`}>
              <GameText variant="body" accessibilityRole="alert">
                {CONFIRM_TEXT[confirm].question}
              </GameText>
              <Button
                variant="primary"
                label={CONFIRM_TEXT[confirm].action}
                testID={`confirm-${confirm}-button`}
                onPress={() => {
                  if (confirm === 'restart') runner.restart();
                  else onQuit();
                }}
              />
              <Button
                variant="secondary"
                label="Cancel"
                testID="cancel-confirm-button"
                onPress={() => setConfirm(null)}
              />
            </View>
          )}
          {!isProduction && !tutorial && confirm === null && <DevTools runner={runner} />}
        </Panel>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  full: { width: '100%' },
});
