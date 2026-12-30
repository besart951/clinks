import type { ViewerContext } from '@clinks/contracts/media-viewer';
import { newId } from '@clinks/domain/ids';
import type { TableReader } from '../../data/database.ts';
import type { MediaViewerRepository } from '../../data/media/viewer-repository.ts';
import type { PublicLanguage } from '../../data/public-language.ts';
import { mockPersonalPortal, mockPlanPosition } from './plan-portal.ts';
import type { PlanSource } from './plan-store.ts';
import { viewerLimits } from '@clinks/domain/media-access';
import { viewerAdmission } from './viewer-admission.ts';
import { viewerSession } from './viewer-session.ts';

export function mockMediaViewer(
	ctx: ViewerContext,
	lang: PublicLanguage,
	data: () => TableReader,
	source: PlanSource,
): MediaViewerRepository {
	const access = viewerAdmission(ctx, lang, source);
	const session = viewerSession(ctx, source, access);
	const { now } = source;
	let challenge: { id: string; email: string; invitation?: string; expires: number; tries: number } | undefined;

	return {
		async plans() {
			const db = data();
			const id = session.recipient(db);
			return id ? mockPersonalPortal(source, db, ctx, id) : [];
		},
		async position(id, p) {
			const db = data();
			const person = session.recipient(db);
			if (!person) return access.fail('error.forbidden');
			if (!mockPlanPosition(source, db, ctx, person, id, p)) return access.fail('error.validation');
		},
		async current() {
			return session.current(data())?.portal ?? null;
		},
		async code(raw, invitation) {
			const id = newId(),
				email = raw.trim().toLowerCase();
			try {
				access.eligible(data(), email, invitation);
				challenge = { id, email, invitation, tries: 0, expires: now() + viewerLimits.codeMilliseconds };
			} catch {
				challenge = undefined;
			}
			return { id };
		},
		async confirm(id, code) {
			if (
				!challenge ||
				challenge.id !== id ||
				challenge.expires <= now() ||
				++challenge.tries > viewerLimits.codeAttempts ||
				code !== '000000'
			)
				return access.fail('error.ws.invalid_code');
			const { email, invitation } = challenge;
			challenge = undefined;
			return session.open(data(), email, null, invitation);
		},

		async account(invitation) {
			const db = data();
			const { key, id } = access.account(db);
			return session.open(db, key, id, invitation);
		},
		async logout() {
			session.logout();
		},
	};
}
