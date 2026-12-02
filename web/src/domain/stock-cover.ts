import { MISSING } from '../lib/format-values';

type Cover = { weeks_of_cover: number | null; units_on_hand: number };

const weeks = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Weeks of cover for display. Cover is undefined when nothing sold recently: stock that does not
 * sell is the slowest-moving there is, and no stock at all has no cover to speak of.
 */
export function formatCover({ weeks_of_cover: cover, units_on_hand: onHand }: Cover): string {
  if (cover !== null) return weeks.format(cover);
  return onHand > 0 ? 'No sales' : MISSING;
}

/** Sorts no-sales stock after every real figure, and empty shelves before them. */
export function coverSortValue({ weeks_of_cover: cover, units_on_hand: onHand }: Cover): number {
  if (cover !== null) return cover;
  return onHand > 0 ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
}
