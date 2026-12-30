/** A payment may be late while an already settled period still grants playback. */
export const orderStatuses = ['pending', 'active', 'past_due', 'ending', 'ended', 'refunded', 'expired'] as const;
export type OrderStatus = (typeof orderStatuses)[number];
