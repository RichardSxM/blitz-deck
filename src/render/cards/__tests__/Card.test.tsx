// AC-3, AC-4, AC-8, AC-15: every card id renders with its spoken label, corner shapes and role;
// each state shows its outline and opacity. No Skia mock here on purpose: Card never imports Skia.
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CARD_COUNT, cardOf, type CardId, type Color } from '@/engine';
import { cardState, names, symbol, type CardStateName } from '@/ui/theme';

import { Card } from '../Card';

const BANNED = /\b(Skip|Reverse|Wild|Draw Two)\b/;

/** The expected spoken label, built independently of labels.ts. */
function expectedLabel(id: CardId, chosen?: Color): string {
  const card = cardOf(id);
  const colorName = card.color ? names.color[card.color] : null;
  if (typeof card.face === 'number') return `${colorName} ${card.face}`;
  const spoken = names.face[card.face].spoken;
  if (colorName) return `${colorName} ${spoken}`;
  return chosen ? `${spoken}, ${names.color[chosen]} chosen` : spoken;
}

function shapesIn(testID: string, shape: Color): number {
  return screen.getByTestId(testID).queryAll((node) => node.props.d === symbol[shape].path).length;
}

const ids = Array.from({ length: CARD_COUNT }, (_, id) => id);

describe('Card faces', () => {
  it.each(ids)('card %i has its spoken label, role and corner shapes', async (id) => {
    await render(<Card cardId={id} faceUp size="md" state="rest" testID={`card-${id}`} />);
    const node = screen.getByTestId(`card-${id}`);
    const card = cardOf(id);

    expect(node.props.accessibilityLabel).toBe(expectedLabel(id));
    expect(node.props.accessibilityLabel).not.toMatch(BANNED);
    expect(node.props.accessibilityRole).toBe('image');
    // md: one shape in each corner for colored cards; none for Prism or Bomb.
    for (const c of ['a', 'b', 'c', 'd'] as const) {
      expect(shapesIn(`card-${id}`, c)).toBe(card.color === c ? 2 : 0);
    }
  });

  it('shows the shape below the glyph at sm, without corners', async () => {
    await render(<Card cardId={0} faceUp size="sm" state="rest" testID="card-0" />);
    expect(shapesIn('card-0', 'a')).toBe(1);
  });

  it('reads a Prism with a chosen color and shows that color shape', async () => {
    await render(
      <Card cardId={100} faceUp size="md" state="rest" chosenColor="b" testID="card-100" />,
    );
    const node = screen.getByTestId('card-100');
    expect(node.props.accessibilityLabel).toBe(expectedLabel(100, 'b'));
    expect(node.props.accessibilityLabel).toBe('Prism plus 4, Cyan chosen');
    expect(shapesIn('card-100', 'b')).toBe(2);
  });

  it('reads a face down card as such', async () => {
    await render(<Card cardId={5} faceUp={false} size="md" state="rest" testID="back" />);
    expect(screen.getByTestId('back').props.accessibilityLabel).toBe(names.faceDown);
  });
});

/** The card body: the view that carries the outline. */
function bodyOf(testID: string) {
  const [body] = screen
    .getByTestId(testID)
    .queryAll((node) => StyleSheet.flatten(node.props.style)?.borderWidth !== undefined);
  if (!body) throw new Error('no card body');
  return StyleSheet.flatten(body.props.style);
}

describe('Card states', () => {
  const states: CardStateName[] = ['rest', 'playable', 'selected', 'disabled'];

  it.each(states)('%s renders its outline, opacity and role', async (state) => {
    await render(<Card cardId={12} faceUp size="md" state={state} testID="card-12" />);
    const node = screen.getByTestId('card-12');
    const body = bodyOf('card-12');
    // The test design scale is 1 (mocked safe area on the default test window).
    expect(body.borderWidth).toBeCloseTo(cardState[state].outline * scaleOf(body), 5);
    expect(body.opacity).toBe(cardState[state].bodyOpacity);
    expect(node.props.accessibilityRole).toBe(
      state === 'playable' || state === 'selected' ? 'button' : 'image',
    );
    expect(node.props.accessibilityState).toEqual({
      selected: state === 'selected',
      disabled: state === 'disabled',
    });
  });

  it('differs by shape or position, not color alone', () => {
    const seen = new Set(
      states.map((s) => {
        const t = cardState[s];
        return `${t.outline}/${t.lift}/${t.bodyOpacity}/${t.scale}`;
      }),
    );
    expect(seen.size).toBe(states.length);
  });
});

/** Recovers the design scale from the rendered radius (md radius token is 10). */
function scaleOf(body: { borderRadius?: unknown }): number {
  return Number(body.borderRadius) / 10;
}
