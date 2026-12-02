// Placeholder seat names (spec 0004, BotRoster). #6 and #9 replace them. Index = seat.

export const ROSTER_NAMES = ['You', 'Volt', 'Nova', 'Pixel'] as const;

export function seatNamesFor(seats: number): string[] {
  return ROSTER_NAMES.slice(0, seats);
}
