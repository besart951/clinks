<script lang="ts">
	import SearchPicker from '#lib/components/common/SearchPicker.svelte';
	import MapLink from '#lib/components/common/MapLink.svelte';
	import MailLink from '#lib/components/common/MailLink.svelte';
	import { untrack } from 'svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import X from '@lucide/svelte/icons/x';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import {
		InlineEditor,
		maskValue,
		readGroup,
		type InlineFieldSpec,
		type InlineSave,
	} from '@clinks/ui/kit/inline-edit';
	import { useWorkspace } from '#lib/workspace.svelte';

	let {
		field,
		onsave,
		onremove,
		autostart = false,
	}: { field: InlineFieldSpec; onsave: InlineSave; onremove?: () => void; autostart?: boolean } = $props();

	const workspace = useWorkspace();
	const editor = new InlineEditor(
		(value) => onsave(value),
		(value) => field.validate?.(value) ?? null,
	);
	let revealed = $state(false);
	const searchable = $derived(field.searchable && !field.readonly);
	const kind = $derived(field.kind ?? 'text');
	const shown = $derived.by(() => {
		if (kind === 'masked' && !revealed) return maskValue(field.value);
		if (kind === 'select') return field.options?.find((option) => option.value === field.value)?.label ?? field.value;
		return field.display ?? field.value;
	});
	const filled = $derived(kind === 'group' ? shown !== '' : field.value !== '');
	const groupDraft = $derived(kind === 'group' ? readGroup(editor.draft) : {});
	const partId = $props.id();

	function setPart(key: string, value: string) {
		editor.draft = JSON.stringify({ ...groupDraft, [key]: value });
	}

	/** Moving between the inputs of a group keeps editing; leaving the group saves. */
	function groupFocusOut(event: FocusEvent) {
		const group = event.currentTarget as HTMLElement;
		if (!group.contains(event.relatedTarget as Node | null)) void blurCommit();
	}

	const inputType = $derived(kind === 'masked' ? 'text' : kind === 'textarea' || kind === 'select' ? 'text' : kind);

	untrack(() => {
		if (autostart && !field.searchable) editor.start(field.value);
	});

	function begin() {
		if (!field.readonly) editor.start(field.value);
	}

	function focusInput(node: HTMLElement) {
		node.focus();
		if (node instanceof HTMLInputElement && node.type === 'text') node.select();
	}

	async function blurCommit() {
		await editor.commit();
	}

	// A label that does not fit wraps: cut off, «1. Mahnung: Zahlungs…» and «1. Mahnung: Gebühr …» read alike.
	// In a list narrower than 24rem (a phone) the label stands above its value, which then has the whole width:
	// an e-mail address or an IBAN stays on one line instead of breaking inside a word.
	const labelClass =
		'text-muted-foreground col-span-2 pt-1.5 text-[13px] leading-4 [overflow-wrap:anywhere] @sm:col-span-1 @sm:py-1';
</script>

<div
	class="reveal-scope hover:bg-accent group/attr grid min-h-8 grid-cols-[minmax(0,1fr)_1.5rem] items-center gap-x-2 rounded-md px-1 transition-colors @sm:grid-cols-[minmax(6rem,8.5rem)_minmax(0,1fr)_1.5rem] @sm:gap-y-2"
	data-revealed={editor.editing ? '' : undefined}
>
	{#if (editor.editing && kind !== 'group') || searchable}
		<label for={partId} class={labelClass}>{field.label}</label>
	{:else}
		<span class={labelClass}>{field.label}</span>
	{/if}
	{#if editor.editing}
		<div class="min-w-0 py-0.5">
			{#if kind === 'group'}
				<div class="flex flex-wrap gap-x-1.5 gap-y-1" role="group" aria-label={field.label} onfocusout={groupFocusOut}>
					{#each field.parts ?? [] as part, index (part.key)}
						<div class="flex min-w-0 flex-col {part.narrow ? 'w-20 flex-none' : 'min-w-32 flex-[1_1_8rem]'}">
							<label for="{partId}-{part.key}" class="text-muted-foreground text-[11px]">{part.label}</label>
							<input
								id="{partId}-{part.key}"
								class="bg-field ring-ring h-7 w-full rounded-md px-1.5 text-sm ring-1 outline-none focus-visible:outline-none"
								value={groupDraft[part.key] ?? ''}
								autocomplete={part.autocomplete}
								inputmode={part.inputmode}
								aria-invalid={editor.error ? 'true' : undefined}
								aria-describedby={editor.error ? partId + '-error' : undefined}
								oninput={(event) => setPart(part.key, event.currentTarget.value)}
								onkeydown={(event) => editor.keydown(event)}
								{@attach (node) => {
									if (index === 0) focusInput(node);
								}}
							/>
						</div>
					{/each}
				</div>
			{:else if kind === 'textarea'}
				<textarea
					class="bg-field ring-ring w-full resize-y rounded-md px-1.5 py-1 text-sm ring-1 outline-none focus-visible:outline-none"
					rows="4"
					id={partId}
					aria-describedby={editor.error ? partId + '-error' : undefined}
					aria-invalid={editor.error ? 'true' : undefined}
					bind:value={editor.draft}
					onkeydown={(event) => editor.keydown(event, true)}
					onblur={blurCommit}
					{@attach focusInput}></textarea>
			{:else if kind === 'select'}
				<select
					class="bg-field ring-ring h-7 w-full rounded-md px-1 text-sm ring-1 outline-none focus-visible:outline-none"
					id={partId}
					aria-describedby={editor.error ? partId + '-error' : undefined}
					aria-invalid={editor.error ? 'true' : undefined}
					bind:value={editor.draft}
					onchange={() => editor.commit()}
					onkeydown={(event) => editor.keydown(event)}
					onblur={blurCommit}
					{@attach focusInput}
				>
					{#each field.options ?? [] as option (option.value)}<option value={option.value}>
							{option.label}
						</option>{/each}
				</select>
			{:else}
				<input
					class="bg-field ring-ring h-7 w-full rounded-md px-1.5 text-sm ring-1 outline-none focus-visible:outline-none {field.mono ||
					kind === 'masked'
						? 'font-mono'
						: ''}"
					type={inputType}
					id={partId}
					aria-describedby={editor.error ? partId + '-error' : undefined}
					aria-invalid={editor.error ? 'true' : undefined}
					bind:value={editor.draft}
					onkeydown={(event) => editor.keydown(event)}
					onblur={blurCommit}
					{@attach focusInput}
				/>
			{/if}
			{#if editor.error}<p class="text-destructive mt-1 text-xs" id={partId + '-error'} role="alert">
					{editor.error}
				</p>{/if}
		</div>
		<span class="text-muted-foreground grid place-items-center">
			{#if editor.saving}<LoaderCircle class="size-3.5 animate-spin" />{/if}
		</span>
	{:else}
		{#snippet value()}
			{#if filled}
				<span
					class="min-w-0 {field.mono || kind === 'masked' ? 'font-mono text-[13px]' : ''} {kind === 'textarea'
						? 'whitespace-pre-wrap'
						: ''}"
				>
					{shown}
				</span>
				{#if field.hint}<span class="text-muted-foreground">· {field.hint}</span>{/if}

				{#if kind === 'select' && !field.readonly}<ChevronDown class="text-muted-foreground size-3.5" />{/if}
			{:else}
				<!-- An empty field may say what applies instead, e.g. «Standardtext». -->
				<span class="text-muted-foreground">{field.display || workspace.t('ui.ws.inline.empty')}</span>
			{/if}
		{/snippet}
		<div class="-ml-1.5 flex min-w-0 items-center gap-1.5 text-sm [overflow-wrap:anywhere]">
			{#if searchable}
				<SearchPicker
					id={partId}
					size="sm"
					options={field.options ?? []}
					value={field.value}
					focusOnMount={autostart}
					onchange={(value) => onsave(value)}
				/>
			{:else if field.readonly}
				<span class="flex min-w-0 items-center gap-1.5 px-1.5 py-1">{@render value()}</span>
			{:else}
				<button
					type="button"
					class="hover:bg-field flex min-w-0 cursor-text items-center gap-1.5 rounded-md px-1.5 py-1 text-start hover:shadow-[0_0_0_1px_var(--input)] {kind ===
						'select' || kind === 'masked'
						? ''
						: 'flex-1'}"
					title={workspace.t('ui.ws.inline.edit_hint')}
					onclick={begin}
				>
					{@render value()}
				</button>
			{/if}
			{#if filled && kind === 'masked'}
				<button
					type="button"
					class="text-muted-foreground hover:text-foreground grid size-6 place-items-center rounded"
					aria-label={revealed ? workspace.t('ui.ws.inline.hide') : workspace.t('ui.ws.inline.show')}
					onclick={() => (revealed = !revealed)}
				>
					{#if revealed}<EyeOff class="size-3.5" />{:else}<Eye class="size-3.5" />{/if}
				</button>
			{/if}
		</div>
		{#if onremove && field.removable && !field.readonly}
			<button
				type="button"
				class="reveal text-muted-foreground hover:text-foreground grid size-6 place-items-center rounded"
				aria-label={workspace.t('ui.ws.inline.remove', { field: field.label })}
				onclick={onremove}
			>
				<X class="size-3.5" />
			</button>
		{:else if field.place}
			<!-- Beside the value, not inside it: the value is itself a button that starts editing. -->
			<MapLink place={field.place} />
		{:else if field.mail}
			<MailLink address={field.mail} />
		{:else}<span></span>{/if}
	{/if}
</div>
