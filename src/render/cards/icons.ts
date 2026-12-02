/**
 * Card icons, drawn for this game (originality checklist item 5). SVG paths on a 48 × 48
 * viewBox, stroked as neon tubes (round caps and joins, no fill).
 *
 *  - block: a hexagon gate with a bar across it (not a circle with a slash)
 *  - flip:  two opposed arrows on parallel lanes (not a circle of arrows)
 *  - plus2: two stacked cards with a plus
 *  - prism: a faceted crystal (table, crown facets, pavilion). No beam and no ray fan, which
 *           would echo a famous album cover (critique F4)
 *  - bomb:  a round body with a shine, a squared cap, a zigzag fuse and a spiky spark. No
 *           straight stem leaving the circle, which reads as the ♂ symbol (critique F3)
 */
export const CARD_ICON_VIEWBOX = 48;

export const cardIcons = {
  block: 'M24 5 L40.5 14.5 L40.5 33.5 L24 43 L7.5 33.5 L7.5 14.5 Z M14 24 H34',
  flip: 'M8 16 H37 M30 9 L37 16 L30 23 M40 32 H11 M18 25 L11 32 L18 39',
  plus2: 'M7 15 H24 V41 H7 Z M17 7 H34 V33 H17 M37 30 V44 M30 37 H44',
  prism:
    'M12 8 H36 L44 17 L24 40 L4 17 Z M4 17 H44 M12 8 L18 17 L24 8 L30 17 L36 8 M18 17 L24 40 M30 17 L24 40',
  bomb:
    'M8 31 A14 14 0 1 0 36 31 A14 14 0 1 0 8 31 Z M14 29 A8 8 0 0 1 19 23 ' +
    'M17 17 V12 H27 V17 M22 12 Q22 5 29 5 Q33 5 35 8 ' +
    'M40 2 V4 M44.5 8 H46.5 M40 12 V14 M43.5 4.5 L45 3 M43.5 11.5 L45 13',
} as const;

export type CardIconName = keyof typeof cardIcons;
