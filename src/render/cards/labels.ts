/**
 * Card names for people (spec 0003, Accessibility contract). Every name comes from `names`
 * tokens, never the engine's internal face names (AC-15).
 *
 *  "Cyan 7", "Magenta Block", "Amber plus 2", "Prism", "Prism plus 4", "Bomb",
 *  "Prism, Cyan chosen", "Prism plus 4, Lime chosen", "Face down card".
 */
import type { Card, Color } from '@/engine';
import { names } from '@/ui/theme';

/** The short face label shown on the card: a digit, "+2", or the face name. */
export function faceLabel(card: Card): string {
  return typeof card.face === 'number' ? String(card.face) : names.face[card.face].label;
}

export function spokenLabel(card: Card | null, chosenColor?: Color): string {
  if (!card) return names.faceDown;
  if (typeof card.face === 'number') {
    return `${card.color ? names.color[card.color] : ''} ${card.face}`.trim();
  }
  const spoken = names.face[card.face].spoken;
  if (card.color) return `${names.color[card.color]} ${spoken}`;
  if (chosenColor && (card.face === 'wild' || card.face === 'wild4')) {
    return `${spoken}, ${names.color[chosenColor]} chosen`;
  }
  return spoken;
}
