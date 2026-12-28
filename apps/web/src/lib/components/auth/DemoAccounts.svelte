<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';

	import KeyRound from '@lucide/svelte/icons/key-round';
	import { useWorkspace } from '#lib/workspace.svelte';

	let { onPick }: { onPick: (email: string, password: string) => void } = $props();
	const workspace = useWorkspace();
	const password = $derived(workspace.demo?.password ?? '');
	const accounts = [
		{ email: 'besi@stille.ch', role: 'ui.ws.auth.demo_admin' },
		{ email: 'sandra.roth@stille.ch', role: 'ui.ws.auth.demo_user' },
		{ email: 'jonas.keller@stille.ch', role: 'ui.ws.auth.demo_accounting' },
		{ email: 'admin@clinks.ch', role: 'ui.ws.auth.demo_platform' },
	];
</script>

<details class="group space-y-2 border-t pt-2 text-sm">
	<summary
		class="touch-target focus-visible:ring-ring flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-md font-medium focus-visible:ring-2"
	>
		<KeyRound class="size-4" />{workspace.t('ui.ws.auth.demo_title')}
		<ChevronDown class="text-muted-foreground ms-auto size-4 group-open:rotate-180" aria-hidden="true" />
	</summary>
	<p class="text-muted-foreground text-xs">{workspace.t('ui.ws.auth.demo_text', { password })}</p>
	<ul class="grid gap-1">
		{#each accounts as account (account.email)}
			<li>
				<button
					type="button"
					class="hover:bg-muted focus-visible:ring-ring flex min-h-10 w-full flex-wrap items-center justify-between gap-x-2 rounded-md px-1 py-1 text-left focus-visible:ring-2"
					onclick={() => onPick(account.email, password)}
				>
					<span class="min-w-0 wrap-anywhere">{account.email}</span>
					<span class="text-muted-foreground shrink-0 text-xs">{workspace.t(account.role)}</span>
				</button>
			</li>
		{/each}
	</ul>
</details>
