export const reserveStates = ['open', 'confirmed'] as const;
export type ReserveState = (typeof reserveStates)[number];
