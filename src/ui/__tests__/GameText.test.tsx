// AC-8, AC-11: GameText caps OS text scaling at type.maxScale, `fixed` opts out, the glow gets
// room to paint without moving layout, and the system font stands in until fonts load.
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { color, fontFamilyFor, fontStatus, type } from '@/ui/theme';

import { GameText } from '../GameText';

function styleOf(text: string) {
  return StyleSheet.flatten(screen.getByText(text).props.style);
}

afterEach(() => fontStatus.reset());

describe('GameText', () => {
  it('caps OS text scaling at the type max scale', async () => {
    await render(<GameText>Hello</GameText>);
    const node = screen.getByText('Hello');

    expect(type.maxScale).toBe(1.3);
    expect(node.props.allowFontScaling).toBe(true);
    expect(node.props.maxFontSizeMultiplier).toBe(type.maxScale);
  });

  it('opts out of OS text scaling when fixed', async () => {
    await render(<GameText fixed>7</GameText>);
    const node = screen.getByText('7');

    expect(node.props.allowFontScaling).toBe(false);
    expect(node.props.maxFontSizeMultiplier).toBeUndefined();
  });

  it('pads a glow and cancels the padding with an equal negative margin', async () => {
    await render(<GameText glow={{ color: color.ui.ink, radius: 6 }}>Glow</GameText>);
    const style = styleOf('Glow');

    expect(Number(style.padding)).toBeGreaterThan(0);
    expect(style.margin).toBe(-Number(style.padding));
    expect(style.textShadowRadius).toBe(style.padding);
  });

  it('adds no padding without a glow', async () => {
    await render(<GameText>Plain</GameText>);
    expect(styleOf('Plain').padding).toBeUndefined();
  });

  it('uses tabular figures when asked', async () => {
    await render(<GameText tabular>123</GameText>);
    expect(styleOf('123').fontVariant).toEqual(['tabular-nums']);
  });

  it('uses the system font until fonts are ready', async () => {
    await render(<GameText>Wait</GameText>);
    expect(styleOf('Wait').fontFamily).toBeUndefined();
  });

  it('uses the registered family once fonts are ready', async () => {
    fontStatus.set('ready');
    await render(<GameText variant="body">Ready</GameText>);
    const spec = type.scale.body;
    expect(styleOf('Ready').fontFamily).toBe(fontFamilyFor(spec.family, spec.weight));
  });
});
