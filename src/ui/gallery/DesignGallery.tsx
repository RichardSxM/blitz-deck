/**
 * The Design Gallery (spec 0003, AC-13): every component, face, size and state on one screen,
 * a stress scene, a throwaway second theme and a live jank meter. Dev only: the route
 * redirects home in production. Use it to tune tokens on device and to take the screenshots
 * for the Impeccable critique (AC-14).
 */
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { COLORS, type CardId, type Color } from '@/engine';
import { Card } from '@/render/cards/Card';
import { ColorShape } from '@/render/cards/CardFace';
import { useEffects } from '@/render/effects/effects';
import { TableBackground } from '@/render/effects/TableBackground';
import { effectsTier, JankMonitor, type JankStats } from '@/render/effects/tier';
import type { Difficulty } from '@/stores/setupStore';
import { tutorialStore, useTutorialProgress } from '@/stores/tutorialStore';
import { Badge } from '@/ui/Badge';
import { BlitzMeter } from '@/ui/BlitzMeter';
import { Button } from '@/ui/Button';
import { ChoiceChips } from '@/ui/ChoiceChips';
import { DIFFICULTIES, difficultyLabel } from '@/ui/difficulty';
import { GameText } from '@/ui/GameText';
import { Icon, ICON_NAMES } from '@/ui/Icon';
import { goHome } from '@/ui/navigation';
import { Panel } from '@/ui/Panel';
import { PlayerChip } from '@/ui/PlayerChip';
import { Toggle } from '@/ui/Toggle';
import {
  cardState,
  color,
  defaultTheme,
  galleryAlt,
  names,
  space,
  ThemeProvider,
  type as typeTokens,
  useScale,
  useTheme,
  type CardSize,
  type CardStateName,
  type TypeVariant,
} from '@/ui/theme';

import { AudioPanel } from './AudioPanel';
import { JankMeter } from './JankMeter';
import { SkiaTypeSample } from './SkiaTypeSample';
import { StressScene } from './StressScene';

// Card ids from the engine's fixed table (spec 0002): numbers, then actions, then wilds, bombs.
const numberId = (c: number, face: number, copy = 0): CardId => c * 18 + (face - 1) * 2 + copy;
const actionId = (c: number, action: number, copy = 0): CardId => 72 + c * 6 + action * 2 + copy;
const PRISM = 96;
const PRISM4 = 100;
const BOMB = 104;

const SIZES: readonly CardSize[] = ['sm', 'md', 'lg'];
const STATES: readonly CardStateName[] = ['rest', 'playable', 'selected', 'disabled'];
const VARIANTS = Object.keys(typeTokens.scale) as TypeVariant[];
const METER_MAX = 5;

function Row({ children, gap = 3 }: { children: ReactNode; gap?: number }) {
  const scale = useScale();
  return <View style={[styles.row, { gap: (space[gap] ?? 12) * scale }]}>{children}</View>;
}

function Caption({ children }: { children: ReactNode }) {
  return (
    <GameText variant="caption" color={color.ui.inkDim}>
      {children}
    </GameText>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  const scale = useScale();
  return (
    <View style={{ alignItems: 'center', gap: space[1] * scale }}>
      {children}
      <Caption>{label}</Caption>
    </View>
  );
}

function ColorSwatches() {
  const scale = useScale();
  return (
    <Row>
      {COLORS.map((c) => (
        <View key={c} style={{ alignItems: 'center', gap: space[1] * scale }}>
          <View
            style={{
              width: 56 * scale,
              height: 36 * scale,
              borderRadius: 8 * scale,
              backgroundColor: color.card[c].dim,
              borderWidth: 2 * scale,
              borderColor: color.card[c].base,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ColorShape shape={c} size={14 * scale} />
          </View>
          <Caption>{names.color[c]}</Caption>
        </View>
      ))}
    </Row>
  );
}

function FullDeck() {
  return (
    <>
      {COLORS.map((c, ci) => (
        <View key={c}>
          <Caption>{names.color[c]}</Caption>
          <Row gap={2}>
            {Array.from({ length: 9 }, (_, f) => {
              const id = numberId(ci, f + 1);
              return (
                <Card key={id} cardId={id} faceUp size="md" state="rest" testID={`card-${id}`} />
              );
            })}
            {[0, 1, 2].map((a) => {
              const id = actionId(ci, a);
              return (
                <Card key={id} cardId={id} faceUp size="md" state="rest" testID={`card-${id}`} />
              );
            })}
          </Row>
        </View>
      ))}
      <Caption>Prism, Prism +4, Bomb, back</Caption>
      <Row gap={2}>
        <Card cardId={PRISM} faceUp size="md" state="rest" testID={`card-${PRISM}`} />
        <Card cardId={PRISM4} faceUp size="md" state="rest" testID={`card-${PRISM4}`} />
        <Card cardId={BOMB} faceUp size="md" state="rest" testID={`card-${BOMB}`} />
        <Card cardId={0} faceUp={false} size="md" state="rest" testID="card-back-md" />
      </Row>
    </>
  );
}

function SizesRow() {
  const sample: { id: CardId; label: string }[] = [
    { id: numberId(1, 7, 1), label: 'number' },
    { id: actionId(2, 0, 1), label: names.face.skip.label },
    { id: PRISM4 + 1, label: names.face.wild4.label },
    { id: BOMB + 1, label: names.face.bomb.label },
  ];
  return (
    <>
      {sample.map(({ id, label }) => (
        <View key={id}>
          <Caption>{label}</Caption>
          <Row gap={4}>
            {SIZES.map((s) => (
              <Labeled key={s} label={s}>
                <Card
                  cardId={id}
                  faceUp
                  size={s}
                  state="rest"
                  testID={s === 'md' ? `card-${id}` : `card-${id}-${s}`}
                />
              </Labeled>
            ))}
          </Row>
        </View>
      ))}
      <Caption>Back</Caption>
      <Row gap={4}>
        {SIZES.map((s) => (
          <Labeled key={s} label={s}>
            <Card cardId={1} faceUp={false} size={s} state="rest" testID={`card-back-${s}`} />
          </Labeled>
        ))}
      </Row>
    </>
  );
}

function StatesRow() {
  const scale = useScale();
  return (
    <Row gap={4}>
      {STATES.map((s, i) => {
        const id = numberId(0, 3 + i, 1);
        return (
          <Labeled key={s} label={`${s} · ${cardState[s].outline}`}>
            <View style={{ paddingTop: cardState.selected.lift * scale }}>
              <Card cardId={id} faceUp size="md" state={s} testID={`card-${id}`} />
            </View>
          </Labeled>
        );
      })}
    </Row>
  );
}

function PrismChosenRow() {
  return (
    <Row gap={2}>
      {COLORS.slice(0, 3).map((c: Color, i) => (
        <Labeled key={`p${c}`} label={names.color[c]}>
          <Card
            cardId={PRISM + 1 + i}
            faceUp
            size="md"
            state="rest"
            chosenColor={c}
            testID={`card-${PRISM + 1 + i}`}
          />
        </Labeled>
      ))}
      <Labeled label={names.color.d}>
        <Card
          cardId={PRISM4 + 2}
          faceUp
          size="md"
          state="rest"
          chosenColor="d"
          testID={`card-${PRISM4 + 2}`}
        />
      </Labeled>
    </Row>
  );
}

/**
 * Spec 0013 AC-10: dev only. Sets the tutorial back to `new`, so the next Play opens it again
 * (on a dev build, where the record survives a reload).
 */
function TutorialReset() {
  const status = useTutorialProgress((s) => s.status);
  return (
    <>
      <Caption>{`Tutorial: ${status}`}</Caption>
      <Button
        variant="secondary"
        label="Reset tutorial"
        testID="dev-reset-tutorial"
        onPress={() => tutorialStore.getState().reset()}
      />
    </>
  );
}

function Controls() {
  const [presses, setPresses] = useState(0);
  const [meter, setMeter] = useState(3);
  return (
    <>
      <Button
        variant="primary"
        label={presses === 0 ? 'Primary' : `Primary · pressed ${presses}`}
        testID="gallery-button-primary"
        onPress={() => setPresses((n) => n + 1)}
      />
      <Button
        variant="secondary"
        label="Secondary"
        testID="gallery-button-secondary"
        onPress={() => undefined}
      />
      <Button
        variant="blitz"
        label="BLITZ!"
        testID="gallery-button-blitz"
        onPress={() => undefined}
      />
      <Row>
        <Button
          variant="icon"
          icon={<Icon name="Pause" />}
          accessibilityLabel="Pause"
          testID="gallery-button-icon"
          onPress={() => undefined}
        />
        <Button
          variant="primary"
          label="Disabled"
          disabled
          testID="gallery-button-disabled"
          onPress={() => undefined}
        />
      </Row>
      <BlitzMeter value={meter} max={METER_MAX} testID="gallery-meter" />
      <Row>
        <Button
          variant="icon"
          icon={<GameText variant="heading">−</GameText>}
          accessibilityLabel="Lower the meter"
          testID="gallery-meter-down"
          onPress={() => setMeter((v) => Math.max(0, v - 1))}
        />
        <Button
          variant="icon"
          icon={<GameText variant="heading">+</GameText>}
          accessibilityLabel="Raise the meter"
          testID="gallery-meter-up"
          onPress={() => setMeter((v) => Math.min(METER_MAX, v + 1))}
        />
      </Row>
    </>
  );
}

function Choices() {
  const [rivals, setRivals] = useState(3);
  const [level, setLevel] = useState<Difficulty>('normal');
  return (
    <>
      <ChoiceChips
        label="Rivals"
        value={rivals}
        onChange={setRivals}
        options={[1, 2, 3].map((n) => ({
          value: n,
          label: String(n),
          accessibilityLabel: n === 1 ? '1 rival' : `${n} rivals`,
          testID: `gallery-rivals-${n}`,
        }))}
      />
      <ChoiceChips
        label="Difficulty"
        value={level}
        onChange={setLevel}
        options={DIFFICULTIES.map((d) => ({
          value: d,
          label: difficultyLabel(d),
          testID: `gallery-difficulty-${d}`,
        }))}
      />
      <Toggles />
    </>
  );
}

/** Spec 0014 AC-3: the neon Toggle, one on and one off, both live. */
function Toggles() {
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  return (
    <View>
      <Toggle label="Toggle (on)" value={on} onChange={setOn} testID="gallery-toggle-on" />
      <Toggle label="Toggle (off)" value={off} onChange={setOff} testID="gallery-toggle-off" />
    </View>
  );
}

function GalleryBody({
  stats,
  onStress,
  onToggleTheme,
  onReset,
  themeName,
}: {
  stats: JankStats | null;
  onStress: () => void;
  onToggleTheme: () => void;
  onReset: () => void;
  themeName: GalleryThemeName;
}) {
  const scale = useScale();
  const theme = useTheme();
  const fx = useEffects();
  const pad = space[4] * scale;

  return (
    <View style={styles.fill}>
      <TableBackground theme={theme} gridShimmer={fx.gridShimmer} />
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <View
          style={{ paddingHorizontal: pad, paddingBottom: space[2] * scale, gap: space[2] * scale }}
        >
          <Row gap={2}>
            <Button
              variant="icon"
              icon={<Icon name="ArrowLeft" />}
              accessibilityLabel="Back"
              testID="gallery-back"
              onPress={goHome}
            />
            <GameText variant="title" accessibilityRole="header">
              Design Gallery
            </GameText>
          </Row>
          <JankMeter stats={stats} />
        </View>
        <ScrollView
          testID="gallery-scroll"
          contentContainerStyle={{ padding: pad, gap: pad, paddingBottom: space[7] * 2 * scale }}
        >
          <Panel title="Stress proof" testID="gallery-panel-stress">
            <Caption>
              30 cards and the particle budget for 30 seconds. Pass: under 1% janky frames.
            </Caption>
            <Row gap={2}>
              <Button
                variant="primary"
                label="Run stress scene"
                testID="gallery-stress"
                onPress={onStress}
              />
              <Button
                variant="secondary"
                label={themeName === 'neonGrid' ? 'Try alt theme' : 'Back to Neon Grid'}
                testID="gallery-theme"
                onPress={onToggleTheme}
              />
              <Button
                variant="secondary"
                label="Reset meter"
                testID="gallery-reset"
                onPress={onReset}
              />
            </Row>
          </Panel>

          <Panel title="Type" testID="gallery-panel-type">
            {VARIANTS.map((v) => (
              <GameText key={v} variant={v} numberOfLines={1}>
                {v} · {typeTokens.scale[v].size}
              </GameText>
            ))}
            <GameText variant="body" tabular>
              Tabular 0123456789
            </GameText>
            <SkiaTypeSample />
          </Panel>

          <Panel title="Colors and shapes" testID="gallery-panel-colors">
            <ColorSwatches />
            <Row gap={2}>
              <Badge label="Brand" tone="brand" testID="gallery-badge-brand" />
              <Badge label="Success" tone="success" testID="gallery-badge-success" />
              <Badge label="Warn" tone="warn" testID="gallery-badge-warn" />
              <Badge label="Danger" tone="danger" testID="gallery-badge-danger" />
            </Row>
          </Panel>

          <Panel title="Every face" testID="gallery-panel-faces">
            <FullDeck />
          </Panel>

          <Panel title="Sizes" testID="gallery-panel-sizes">
            <SizesRow />
          </Panel>

          <Panel title="States" testID="gallery-panel-states">
            <StatesRow />
            <Caption>Prism with a chosen color</Caption>
            <PrismChosenRow />
          </Panel>

          <Panel title="Controls" testID="gallery-panel-controls">
            <Controls />
          </Panel>

          <Panel title="Choices" testID="gallery-panel-choices">
            <Choices />
          </Panel>

          <Panel title="Audio" testID="gallery-panel-audio">
            <AudioPanel />
          </Panel>

          <Panel title="Tutorial" testID="gallery-panel-tutorial">
            <TutorialReset />
          </Panel>

          <Panel title="Players" testID="gallery-panel-players">
            <PlayerChip name="Nova" cardCount={4} active testID="gallery-chip-active" />
            <PlayerChip name="Rook" cardCount={1} active={false} testID="gallery-chip-idle" />
            <PlayerChip
              name="Captain Longname of the Ninth Table"
              cardCount={12}
              active={false}
              testID="gallery-chip-long"
            />
          </Panel>

          <Panel title="Icons" testID="gallery-panel-icons">
            <Row>
              {ICON_NAMES.map((name) => (
                <Labeled key={name} label={name}>
                  <Icon name={name} />
                </Labeled>
              ))}
            </Row>
          </Panel>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** The gallery composes its own look (spec 0015): the default, or the throwaway `galleryAlt`. */
type GalleryThemeName = 'neonGrid' | 'galleryAlt';
const GALLERY_THEMES = { neonGrid: defaultTheme, galleryAlt } as const;

export function DesignGallery() {
  const [themeName, setThemeName] = useState<GalleryThemeName>('neonGrid');
  const [stress, setStress] = useState(false);
  const [stats, setStats] = useState<JankStats | null>(null);
  const [resetKey, setResetKey] = useState(0);

  const reset = () => {
    setStats(null);
    setResetKey((k) => k + 1);
    effectsTier.reset();
  };
  const toggleTheme = () => setThemeName((t) => (t === 'neonGrid' ? 'galleryAlt' : 'neonGrid'));

  return (
    <ThemeProvider theme={GALLERY_THEMES[themeName]}>
      <View style={styles.fill} testID="design-gallery">
        <JankMonitor onStats={setStats} resetKey={resetKey} />
        {stress ? (
          <StressScene
            stats={stats}
            onClose={() => {
              setStress(false);
              reset();
            }}
            onToggleTheme={toggleTheme}
          />
        ) : (
          <GalleryBody
            stats={stats}
            themeName={themeName}
            onStress={() => {
              reset();
              setStress(true);
            }}
            onToggleTheme={toggleTheme}
            onReset={reset}
          />
        )}
      </View>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' },
});
