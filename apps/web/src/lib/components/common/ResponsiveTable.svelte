<script lang="ts" module>
	import type { Snippet } from 'svelte';

	/**
	 * One column. `primary` is the row's name (a row header, and the title of its card); `warning` is what needs
	 * attention and stays visible in the card; `detail` (the default) shows as «Label: value» in the card.
	 */
	export interface Column<T> {
		id: string;
		label: string;
		cell: Snippet<[T]>;
		kind?: 'primary' | 'warning' | 'detail';
		/** A heading other than the plain label, e.g. a `SortHeader`; the column keeps its `aria-sort`. */
		header?: Snippet;
		sort?: 'ascending' | 'descending';
		/** Only from this table width on (a wide table): `md` 40rem, `lg` 56rem, `xl` 72rem. */
		from?: 'md' | 'lg' | 'xl';
		/** Left out of the card on narrow widths. */
		card?: boolean;
		align?: 'end';
		/** Nothing to show for this row: the card leaves the line out. */
		empty?: (row: T) => boolean;
	}

	/** The region, caption and headers must describe the same rows on a wide table and on cards. */
	export interface TableDefinition<T> {
		label: string;
		key: (row: T) => string;
		columns: Column<T>[];
	}
</script>

<!--
	A table while it has room, a list of cards below 40rem of its own width: each card names the row first, keeps
	warnings in view and labels the other values. It is still one table, so headers and cells stay related for
	assistive technology; the wrapper scrolls on its own if a wide table does not fit.
-->
<script lang="ts" generics="T">
	let {
		rows,
		definition,
		onrowclick,
	}: {
		rows: T[];
		definition: TableDefinition<T>;
		/** The primary cell also carries a link for keyboard use and new tabs. */
		onrowclick?: (row: T) => void;
	} = $props();
	const { label, key, columns } = $derived(definition);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling region must be reachable by keyboard) -->
<div class="rtable mobile-panel rounded-xl border" role="region" aria-label={label} tabindex="0">
	<table class="w-full caption-bottom text-sm">
		<caption class="sr-only">{label}</caption>
		<thead class="text-muted-foreground border-b text-left text-xs font-medium">
			<tr>
				{#each columns as column (column.id)}
					<th
						scope="col"
						class="h-10 px-3 font-medium whitespace-nowrap {column.align === 'end' ? 'text-right' : ''}"
						data-from={column.from}
						aria-sort={column.sort}
					>
						{#if column.header}{@render column.header()}{:else}{column.label}{/if}
					</th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each rows as row (key(row))}
				<tr
					class="hover:bg-muted/50 border-b last:border-0 {onrowclick ? 'cursor-pointer' : ''}"
					onclick={onrowclick ? () => onrowclick(row) : undefined}
				>
					{#each columns as column (column.id)}
						{#if column.kind === 'primary'}
							<th scope="row" class="px-3 py-2 text-left font-normal" data-from={column.from}>
								{@render column.cell(row)}
							</th>
						{:else}
							<td
								class="px-3 py-2 {column.align === 'end' ? 'text-right tabular-nums' : ''}"
								data-label={column.label}
								data-kind={column.kind ?? 'detail'}
								data-from={column.from}
								data-card={column.card === false ? 'false' : undefined}
								data-empty={column.empty?.(row) ? '' : undefined}
							>
								{@render column.cell(row)}
							</td>
						{/if}
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.rtable {
		container-type: inline-size;
		overflow-x: auto;
	}

	/* A wide table drops its secondary columns as it narrows. */
	@container (width < 72rem) {
		[data-from='xl'] {
			display: none;
		}
	}
	@container (width < 56rem) {
		[data-from='lg'] {
			display: none;
		}
	}
	@container (width < 40rem) {
		[data-from='md'] {
			display: none;
		}

		/* Cards: the row's name, its warning, then the labelled values. */
		table,
		tbody,
		tr {
			display: block;
		}
		thead {
			display: none;
		}
		tr {
			display: grid;
			gap: 0.25rem;
			padding-block: 0.75rem;
			padding-inline: 0.75rem;
		}
		tr > th,
		tr > td {
			padding: 0;
		}
		tr > th {
			display: block;
		}
		.rtable td:not([data-card='false']):not([data-empty]) {
			display: block;
			text-align: start;
		}
		.rtable td[data-card='false'],
		.rtable td[data-empty] {
			display: none;
		}
		td[data-kind='detail']::before {
			content: attr(data-label) ': ';
			color: var(--muted-foreground);
		}
	}

	@media (width < 48rem) {
		@container (width < 40rem) {
			tr {
				padding: 1rem;
				gap: 0.375rem;
				grid-template-columns: minmax(0, 1fr);
				overflow-wrap: anywhere;
			}
			tr > th {
				font-size: 1rem;
				line-height: 1.4;
			}
			tr > th :global(.pav) {
				width: 2.5rem;
				height: 2.5rem;
				font-size: 0.875rem;
				border-radius: 0.875rem;
			}
		}
	}
</style>
