import type { PlanView } from '@clinks/contracts/media-assignments';
import type { ViewerContext, ViewerSummary } from '@clinks/contracts/media-viewer';
import { ApiClient } from './api-client.ts';
import { MockApiError } from './database.ts';
import type { PublicLanguage } from './public-booking.ts';

export interface MediaViewerRepository {
	current(): Promise<ViewerSummary | null>;
	code(email: string, invitation?: string): Promise<{ id: string }>;
	confirm(id: string, code: string): Promise<ViewerSummary>;
	account(invitation?: string): Promise<ViewerSummary>;
	plans(): Promise<PlanView[]>;
	position(id: string, p: NonNullable<PlanView['position']>): Promise<void>;
	logout(): Promise<void>;
}
export async function mediaViewerRepository(ctx: ViewerContext, lang: PublicLanguage): Promise<MediaViewerRepository> {
	const origin = import.meta.env.VITE_API_URL;
	if (!origin) return (await import('./mock-media-viewer.ts')).mockMediaViewer(ctx, lang);
	const client = new ApiClient(origin, lang.locale, lang.t);
	const path = '/public/media/' + encodeURIComponent(ctx.tenantId) + '/' + ctx.scope + '/viewer';
	return {
		async current() {
			try {
				return await client.request<ViewerSummary>('GET', path);
			} catch (e) {
				if (e instanceof MockApiError && e.code === 'unauthorized') return null;
				throw e;
			}
		},
		code: (email, invitation) => client.request('POST', path + '/code', { email, invitation }),
		confirm: (id, code) => client.request('POST', path + '/confirm', { id, code }),
		async account(invitation) {
			if (!(await client.refresh())) throw new MockApiError('unauthorized', lang.t('error.unauthorized'));
			try {
				return await client.request<ViewerSummary>('POST', path + '/account', { invitation });
			} finally {
				client.forget();
			}
		},
		plans: () => client.request('GET', path + '/plans'),
		position: (id, p) => client.request('PUT', path + '/plans/' + encodeURIComponent(id) + '/position', p),
		async logout() {
			await client.request('DELETE', path);
			client.forget();
		},
	};
}
