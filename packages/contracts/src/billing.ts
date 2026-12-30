import { planCodes } from '@clinks/domain/modules';
import { z } from 'zod';

export const checkoutRequest = z.object({ plan: z.enum(planCodes), cycle: z.enum(['monthly', 'yearly']) });
export type CheckoutRequest = z.infer<typeof checkoutRequest>;
