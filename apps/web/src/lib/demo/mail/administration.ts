import type { TenantId } from '@clinks/domain/ids';
import { ApiError } from '../../data/api-error.ts';
import type { TableTransaction, TableName } from '../../data/database.ts';
import { repositoryScope } from '../../data/record-policy.ts';
import type { RequestContext } from '../../data/repository.ts';

export const demoSpfInclude = '_spf.clinks.ch';
export type Administration = ReturnType<typeof administration>;

export function administration(db: TableTransaction, context: RequestContext) {
	const error = (code: 'not_found' | 'conflict' | 'forbidden', key: string) =>
		new ApiError(code, context.localize(key));
	const missing = () => error('not_found', 'error.ws.not_found');
	const invalid = (field: string, key: string) =>
		new ApiError('validation', context.localize('error.validation'), { [field]: context.localize(key) });
	function scope() {
		if (!context.can('settings.manage')) throw error('forbidden', 'error.forbidden');
		return repositoryScope(context, 'settings.manage');
	}
	async function run<T>(work: (tenantId: TenantId) => T, changed: readonly TableName[] = [], expected = scope()) {
		return db.request(() => {
			expected.check();
			return work(expected.tenantId);
		}, changed);
	}
	const domains = (tenantId: TenantId) => db.table('mailDomains').filter((row) => row.tenantId === tenantId);
	const senders = (tenantId: TenantId) => db.table('mailSenders').filter((row) => row.tenantId === tenantId);
	return { db, scope, run, error, missing, invalid, domains, senders, localize: context.localize };
}
