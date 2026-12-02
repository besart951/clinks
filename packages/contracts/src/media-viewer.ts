import { z } from 'zod';
import { mediaScopes } from '@clinks/domain/media';

export const viewerContext = z.object({ tenantId: z.uuid(), scope: z.enum(mediaScopes) });
export type ViewerContext = z.infer<typeof viewerContext>;
export const viewerSummary = viewerContext.extend({ viewerId: z.uuid(), linkedPatient: z.boolean() });
export type ViewerSummary = z.infer<typeof viewerSummary>;
export const viewerPortal = viewerSummary.extend({ showOrders: z.boolean() });
export type ViewerPortal = z.infer<typeof viewerPortal>;
export const invitePatientViewer = z.object({ partyId: z.uuid(), email: z.email().max(254).trim().toLowerCase() });
export const viewerCodeRequest = z.object({
	email: z.email().max(254).trim().toLowerCase(),
	invitation: z.string().min(32).max(128).optional(),
});
export const viewerChallenge = z.object({ id: z.uuid() });
export const viewerConfirm = z.object({ id: z.uuid(), code: z.string().regex(/^\d{6}$/) });
export const viewerAccount = z.object({ invitation: z.string().min(32).max(128).optional() });
