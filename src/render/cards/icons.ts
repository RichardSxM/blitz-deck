/**
 * Card icons, drawn for this game (originality checklist item 5). SVG paths on a 48 × 48
 * viewBox, stroked as neon tubes (round caps and joins, no fill).
 *
 *  - block: a hexagon gate with a bar across it (not a circle with a slash)
 *  - flip:  two opposed arrows on parallel lanes (not a circle of arrows)
 *  - plus2: two stacked cards with a plus
 *  - prism: a triangular prism splitting one beam into rays
 *  - bomb:  a round bomb with a fuse and a spark
 */
export const CARD_ICON_VIEWBOX = 48;

export const cardIcons = {
  block: 'M24 5 L40.5 14.5 L40.5 33.5 L24 43 L7.5 33.5 L7.5 14.5 Z M14 24 H34',
  flip: 'M8 16 H37 M30 9 L37 16 L30 23 M40 32 H11 M18 25 L11 32 L18 39',
  plus2: 'M7 15 H24 V41 H7 Z M17 7 H34 V33 H17 M37 30 V44 M30 37 H44',
  prism: 'M22 7 L39 37 H5 Z M1 28 L14 24 M31.5 22 L46 15 M33.3 25.2 L47 24 M35.1 28.4 L46 33',
  bomb: 'M8 29 A13 13 0 1 0 34 29 A13 13 0 1 0 8 29 Z M30 19 L34 15 M34 15 Q37 8 42 9 M44 3 V6 M47 7 L45 8 M41 4.5 L42.5 6.5',
} as const;

export type CardIconName = keyof typeof cardIcons;
