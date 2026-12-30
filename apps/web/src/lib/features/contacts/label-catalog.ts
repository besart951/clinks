import type { TableChanges } from '../../data/table-changes.ts';
import type { ListQueries } from '../../data/workspace-api.ts';
import { Resource } from '../../state/resource.svelte.ts';
import { loadLabelCatalog } from './contact-labels.ts';

type Source = {
	readonly changes: TableChanges;
	readonly api: ListQueries<'labelGroups' | 'labels'>;
};

/** Groups and options can reach a newly opened workspace in separate sync batches. */
export function labelCatalog(source: Source) {
	return new Resource(source.changes, ['labelGroups', 'labels'], () => loadLabelCatalog(source));
}
