import type { NewsletterFormInput, NewsletterFormView } from '@clinks/contracts/newsletter';
import { newId } from '@clinks/domain/ids';
import { type TableRequest } from '../../data/database.ts';
import type { NewsletterForms } from '../../data/newsletter/repositories.ts';
import { type RequestContext } from '../../data/repository.ts';
import { allowedCaller, mockError } from '../repository.ts';
import { visibleOptions } from '../parties/labels.ts';
import { formLabelProblem } from '@clinks/domain/audience-labels';
import { labelErrors } from '@clinks/domain/contact-labels';
import { randomPart } from './tokens.ts';

export function demoNewsletterForms(db: TableRequest, context: RequestContext): NewsletterForms {
	return {
		list(): Promise<NewsletterFormView[]> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'settings.manage');
				return db
					.table('newsletterForms')
					.filter((row) => row.tenantId === tenantId)
					.map(({ tenantId: _tenant, ...form }) => form);
			});
		},

		save(id: string | null, input: NewsletterFormInput): Promise<NewsletterFormView> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'settings.manage');
				const forms = db.table('newsletterForms');
				let form = forms.find((row) => row.id === id && row.tenantId === tenantId);
				if (id && !form) throw mockError(context, 'not_found', 'error.ws.not_found');
				const problem = formLabelProblem(input.labels, visibleOptions(db, context, tenantId));
				if (problem) throw mockError(context, 'validation', labelErrors[problem]);
				if (form) {
					// Earlier demo snapshots lack a timestamp for the form. Preserve the
					// wording that is available before the first edit in this version.
					for (const pending of db.table('newsletterRequests')) {
						if (pending.tenantId === tenantId && pending.formId === form.id) pending.consentText ??= form.consentText;
					}
					Object.assign(form, input);
				} else {
					form = { ...input, id: newId(), tenantId, token: `${tenantId.slice(-8)}-${randomPart(12)}` };
					forms.push(form);
				}
				const { tenantId: _tenant, ...view } = form;
				return view;
			}, ['newsletterForms', 'newsletterRequests']);
		},

		remove(id: string): Promise<void> {
			return db.request(() => {
				const { tenantId } = allowedCaller(context, 'settings.manage');
				const forms = db.table('newsletterForms');
				const index = forms.findIndex((row) => row.id === id && row.tenantId === tenantId);
				if (index < 0) throw mockError(context, 'not_found', 'error.ws.not_found');
				forms.splice(index, 1);
			}, ['newsletterForms']);
		},
	};
}
