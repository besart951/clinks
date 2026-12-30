import type { PlanView } from '@clinks/contracts/media-assignments';
import type { ViewerPortal } from '@clinks/contracts/media-viewer';

export interface MediaViewerRepository {
	current(): Promise<ViewerPortal | null>;
	code(email: string, invitation?: string): Promise<{ id: string }>;
	confirm(id: string, code: string): Promise<ViewerPortal>;
	account(invitation?: string): Promise<ViewerPortal>;
	plans(): Promise<PlanView[]>;
	start?(plan: PlanView, resume: boolean): Promise<PlanView>;
	position(id: string, p: NonNullable<PlanView['position']>): Promise<void>;
	logout(): Promise<void>;
}
