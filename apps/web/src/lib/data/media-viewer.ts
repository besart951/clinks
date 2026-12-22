import type { PlanView } from '@clinks/contracts/media-assignments';
import type { ViewerContext, ViewerPortal } from '@clinks/contracts/media-viewer';
import { ApiClient } from './api-client.ts';
import { ApiError } from './api-error.ts';
import type { PublicLanguage } from './public-booking.ts';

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
export async function mediaViewerRepository(ctx: ViewerContext, lang: PublicLanguage): Promise<MediaViewerRepository> {
	const origin = import.meta.env.VITE_API_URL;
	if (!origin) return (await import('../demo/media-viewer.ts')).mockMediaViewer(ctx, lang);
	const client = new ApiClient(origin, lang.locale, lang.t);
	const path = '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope + '/viewer';
	return {
		async current() {
			try {
				return await client.request<ViewerPortal>('GET', path);
			} catch (e) {
				if (e instanceof ApiError && e.code === 'unauthorized') return null;
				throw e;
			}
		},
		code: (email, invitation) => client.request('POST', path + '/code', { email, invitation }),
		confirm: (id, code) => client.request('POST', path + '/confirm', { id, code }),
		async account(invitation) {
			if (!(await client.refresh()))
				throw new ApiError('unauthorized', lang.t('error.unauthorized'), {}, 'error.unauthorized');
			try {
				return await client.request<ViewerPortal>('POST', path + '/account', { invitation });
			} finally {
				client.forget();
			}
		},
		start: (plan, resume) =>
			client.request('POST', path + '/plans/' + encodeURIComponent(plan.id) + '/training', {
				access: plan.access,
				resumeId: resume ? plan.trainingId : undefined,
			}),
		plans: () => client.request('GET', path + '/plans'),
		position: (id, p) => client.request('PUT', path + '/plans/' + encodeURIComponent(id) + '/position', p),
		async logout() {
			await client.request('DELETE', path);
			client.forget();
		},
	};
}
