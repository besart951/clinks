<script lang="ts">
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import { onMount } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import SettingsCard from '@clinks/ui/kit/SettingsCard.svelte';
	import type { MediaScope } from '@clinks/domain/media';
	import { librarySettings, type LibrarySettings } from '@clinks/contracts/media-settings';
	import { useWorkspace } from '#lib/workspace.svelte';
	import MediaCategories from './MediaCategories.svelte';
	let { scope }: { scope: MediaScope } = $props();
	const workspace = useWorkspace();
	let draft = $state<LibrarySettings | null>(null);
	let hasCatalog = $state(false);
	let busy = $state(false),
		error = $state(''),
		saved = $state(false);
	const flags = [
		['internalLibrary', 'internal_library'],
		['publicCatalog', 'public_catalog'],
		['personalAssignments', 'personal_assignments'],
		['sales', 'sales'],
	] as const;
	const days = [
		['minDays', 'min_days'],
		['defaultDays', 'default_days'],
		['maxDays', 'max_days'],
	] as const;
	async function load() {
		busy = true;
		error = '';
		saved = false;
		try {
			draft = await workspace.mediaSettings.get(scope);
			hasCatalog = draft.publicCatalog;
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!draft || busy) return;
		error = '';
		saved = false;
		const parsed = librarySettings.safeParse($state.snapshot(draft));
		if (!parsed.success) {
			error = workspace.t(
				parsed.error.issues[0]?.message === 'error.media.days' ? 'error.media.days' : 'error.validation',
			);
			return;
		}
		busy = true;
		try {
			draft = await workspace.mediaSettings.save(scope, parsed.data);
			hasCatalog = draft.publicCatalog;
			saved = true;
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		void load();
	});
</script>

{#if error}<div class="mb-3" role="alert">
		<p>{error}</p>
		<Button variant="outline" disabled={busy} onclick={load}>{workspace.t('ui.ws.media.reload')}</Button>
	</div>{/if}
{#if draft}
	<form onsubmit={save} oninput={() => (saved = false)} class="space-y-4">
		<fieldset disabled={busy} class="grid min-w-0 max-w-3xl gap-4">
			<SettingsCard card={{ title: workspace.t('ui.ws.module.' + scope) }}>
				<div class="grid gap-4">
					<label class="grid gap-1 text-sm">
						{workspace.t('ui.ws.media.display_name')}<Input
							maxlength={100}
							bind:value={draft.displayName}
							placeholder={workspace.t('ui.ws.media.library.' + scope)}
						/>
					</label>
					<div class="grid divide-y rounded-lg border">
						{#each flags as [flag, label] (flag)}<label class="flex min-h-14 items-start gap-3 px-3 py-2.5 text-sm">
								<Switch bind:checked={draft[flag]} class="mt-0.5" />
								<span class="min-w-0">
									{workspace.t('ui.ws.media.' + label)}
									<span class="text-muted-foreground block text-xs leading-relaxed">
										{workspace.t('ui.ws.media.' + label + '_hint')}
									</span>
								</span>
							</label>{/each}
					</div>
					{#if draft.personalAssignments}<fieldset class="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
							<legend class="mb-2 text-sm font-medium">{workspace.t('ui.ws.media.duration')}</legend>
							{#each days as [key, label] (key)}<label class="grid min-w-0 gap-1 text-sm">
									{workspace.t('ui.ws.media.' + label)}<Input
										type="number"
										min={1}
										max={3650}
										required
										bind:value={draft[key]}
									/>
								</label>{/each}
						</fieldset>{/if}
				</div>
			</SettingsCard>
			<SettingsCard
				card={{ title: workspace.t('ui.ws.media.categories'), description: workspace.t('ui.ws.media.categories_hint') }}
			>
				<MediaCategories bind:categories={draft.categories} />
			</SettingsCard>
		</fieldset>
		<div class="flex flex-wrap items-center gap-3">
			{#if hasCatalog && workspace.session.tenantId}<Button
					variant="outline"
					href={routeHash(publicRoutes.mediaCatalog(workspace.session.tenantId, scope))}
					target="_blank"
					rel="noopener noreferrer"
				>
					{workspace.t('ui.ws.videos.open_catalog')}
				</Button>{/if}
			<Button type="submit" disabled={busy}>{workspace.t('ui.save')}</Button>
			{#if saved}<span role="status" class="text-sm">{workspace.t('ui.ws.media.saved')}</span>{/if}
		</div>
	</form>
{:else if busy}<p role="status">{workspace.t('ui.ws.booking.loading')}</p>{/if}
