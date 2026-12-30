import { z } from 'zod';

export const pushPreferences = z.object({ login: z.boolean(), activity: z.boolean() });
export const pushRegistration = pushPreferences.extend({ token: z.string().trim().min(32).max(4096).nullable() });
export const pushState = pushPreferences.extend({ available: z.boolean() });
export type PushRegistration = z.infer<typeof pushRegistration>;
