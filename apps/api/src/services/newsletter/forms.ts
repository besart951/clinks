import { formLabelProblem } from '@clinks/domain/audience-labels';
import { labelErrors } from '@clinks/domain/contact-labels';
import type { NewsletterFormInput, NewsletterFormView } from '@clinks/contracts/newsletter';
import { type Tx } from '@clinks/db/scope';
import { uuid } from '../../crypto.ts';
import { ApiError } from '../../errors.ts';
import type { AccessClaims } from '../../tokens.ts';
import { audit } from '../audit.ts';
import type { Caller, Services } from '../context.ts';
import { labelOptions } from '../parties/label-options.ts';
import { withPermission } from '../permissions.ts';
import { formToken } from './form-token.ts';

type FormSettings = Pick<Services, 'db' | 'now'>;
const formColumns = ['id', 'token', 'title', 'intro', 'labels', 'consentText', 'active'] as const;

/** Settings › E-Mail › Anmeldeformulare. */
export class NewsletterForms {
	readonly #services: FormSettings;
	constructor(services: FormSettings) {
		this.#services = services;
	}

	list(claims: AccessClaims): Promise<NewsletterFormView[]> {
		return withPermission(this.#services.db, claims, 'settings.manage', (tx) =>
			tx.selectFrom('newsletterForms').select(formColumns).orderBy('createdAt').execute(),
		);
	}

	save(claims: AccessClaims, id: string | null, input: NewsletterFormInput, caller: Caller) {
		return withPermission(this.#services.db, claims, 'settings.manage', async (tx, scope) => {
			await checkFormLabels(tx, input.labels);
			const values = { ...input, labels: JSON.stringify(input.labels), updatedAt: this.#services.now() };
			const saved = id
				? await tx
						.updateTable('newsletterForms')
						.set(values)
						.where('id', '=', id)
						.returning(formColumns)
						.executeTakeFirst()
				: await tx
						.insertInto('newsletterForms')
						.values({ ...values, id: uuid(), tenantId: scope.tenantId, token: formToken(scope.tenantId) })
						.returning(formColumns)
						.executeTakeFirstOrThrow();
			if (!saved) throw new ApiError(404, 'error.ws.not_found');
			await audit(
				tx,
				{ action: 'newsletter.form_saved', actorId: scope.userId, tenantId: scope.tenantId, target: saved.id },
				caller,
			);
			return saved;
		});
	}

	remove(claims: AccessClaims, id: string, caller: Caller) {
		return withPermission(this.#services.db, claims, 'settings.manage', async (tx, scope) => {
			const removed = await tx.deleteFrom('newsletterForms').where('id', '=', id).executeTakeFirst();
			if (removed.numDeletedRows === 0n) throw new ApiError(404, 'error.ws.not_found');
			await audit(
				tx,
				{ action: 'newsletter.form_removed', actorId: scope.userId, tenantId: scope.tenantId, target: id },
				caller,
			);
		});
	}
}

async function checkFormLabels(tx: Tx, ids: readonly string[]) {
	const problem = formLabelProblem(ids, await labelOptions(tx, ids));
	if (problem) throw new ApiError(400, labelErrors[problem]);
}
