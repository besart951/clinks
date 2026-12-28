<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** E-mail addresses as removable chips; Enter, a comma or leaving the field adds the typed one. */
	let { id, emails = $bindable() }: { id: string; emails: string[] } = $props();
	const workspace = useWorkspace();
	let draft = $state('');
	let invalid = $state(false);

	function add(input: HTMLInputElement) {
		const value = draft.trim().replace(/,$/, '').trim();
		if (!value) return true;
		// The field is type="email", so the browser's own check decides what an address is.
		if (!input.checkValidity()) {
			invalid = true;
			return false;
		}
		if (!emails.includes(value)) emails = [...emails, value];
		draft = '';
		invalid = false;
		return true;
	}

	function keydown(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
		// An Enter that confirms an IME composition is not ours to act on.
		if (event.isComposing || event.keyCode === 229) return;
		if (event.key === 'Enter' || event.key === ',') {
			event.preventDefault();
			add(event.currentTarget);
		} else if (event.key === 'Backspace' && draft === '' && emails.length) {
			emails = emails.slice(0, -1);
		}
	}
</script>

<div
	class="border-input dark:bg-input/30 focus-within:border-ring focus-within:ring-ring/50 flex min-h-11 flex-wrap items-center gap-1.5 rounded-md border bg-transparent px-2 py-1 max-md:py-0 shadow-xs focus-within:ring-[3px]"
>
	{#if emails.length}<ul class="contents">
			{#each emails as email (email)}<li
					class="bg-muted inline-flex max-w-full min-w-0 items-center gap-1 rounded-md py-0.5 ps-2 pe-0.5 text-xs"
				>
					<span class="truncate">{email}</span>
					<button
						type="button"
						class="touch-target hover:bg-background focus-visible:ring-ring/50 grid size-6 shrink-0 place-items-center rounded focus-visible:ring-[3px] focus-visible:outline-none"
						aria-label={workspace.t('ui.ws.booking.remove_email', { email })}
						onclick={() => (emails = emails.filter((entry) => entry !== email))}
					>
						<X class="size-3.5" aria-hidden="true" />
					</button>
				</li>{/each}
		</ul>{/if}
	<input
		{id}
		type="email"
		autocomplete="off"
		enterkeyhint="done"
		class="placeholder:text-muted-foreground h-8 min-w-40 flex-1 bg-transparent text-sm outline-none max-md:-my-px max-md:h-11 max-md:w-0 max-md:min-w-[min(100%,10rem)] max-md:text-base"
		placeholder={workspace.t('ui.ws.booking.email_placeholder')}
		aria-invalid={invalid}
		aria-describedby="{id}-hint{invalid ? ` ${id}-error` : ''}"
		bind:value={draft}
		oninput={() => (invalid = false)}
		onkeydown={keydown}
		onblur={(event) => add(event.currentTarget)}
	/>
</div>
{#if invalid}<p id="{id}-error" class="text-destructive text-xs" aria-live="polite">
		{workspace.t('ui.ws.booking.email_invalid')}
	</p>{/if}
