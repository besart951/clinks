<script lang="ts">
	import type { ContactLabel } from '@clinks/domain/contact-labels';
	import { labelColorClasses } from '#lib/features/contacts/contact-labels';

	/** One label as a coloured chip; an archived one is greyed but still named. */
	let { label, group }: { label: Pick<ContactLabel, 'name' | 'color' | 'archived'>; group?: string } = $props();
</script>

<span
	class="inline-flex max-w-full items-center rounded-full border px-2 py-0.5 text-xs whitespace-nowrap {labelColorClasses[
		label.color
	]} {label.archived ? 'opacity-60' : ''}"
	title={group ? `${group}: ${label.name}` : label.name}
>
	<span class="truncate">{label.name}</span>
</span>
