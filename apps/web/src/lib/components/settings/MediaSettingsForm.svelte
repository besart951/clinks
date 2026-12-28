<script lang="ts">
	import SwitchRow from '#lib/components/common/SwitchRow.svelte';
	import { publicRoutes, routeHash } from '@clinks/contracts/public-links';
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import Library from '@lucide/svelte/icons/library';
	import Tags from '@lucide/svelte/icons/tags';

	import type { MediaScope } from '@clinks/domain/media';
	import { librarySettings, type LibrarySettings } from '@clinks/contracts/media-settings';
	import FormField from '#lib/components/common/FormField.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import MediaStorage from './MediaStorage.svelte';
	import MediaCategories from './MediaCategories.svelte';

	/**
	 * A library's settings, saved change by change: the name on Enter or blur, each switch as it changes, a category with
	 * its button. Only the duration limits, which must stay in order, are saved together with «Dauer speichern».
	 */
	let { scope, onchange }: { scope: MediaScope; onchange?: () => void } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let settings = $state<LibrarySettings | null>(null);
	let loading = $state(false),
		error = $state(''),
		durationError = $state('');
	let duration = $state({ minDays: 0, defaultDays: 0, maxDays: 0 }),
		/** The name as typed: a save finishing meanwhile must not overwrite it. */
		name = $state('');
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

	/** What the server holds; `settings` shows it with the changes still on their way. */
	let confirmed: LibrarySettings | null = null;
	/** Changes are saved one after the other, each on the revision the one before left. */
	let queue: Promise<unknown> = Promise.resolve();

	function take(next: LibrarySettings) {
		confirmed = next;
		settings = next;
		name = next.displayName;
		duration = { minDays: next.minDays, defaultDays: next.defaultDays, maxDays: next.maxDays };
	}

	async function load() {
		loading = true;
		error = '';
		try {
			take(await workspace.mediaSettings.get(scope));
		} catch (e) {
			error = workspace.message(e);
		} finally {
			loading = false;
		}
	}

	const pick = (from: LibrarySettings, keys: string[]) =>
		Object.fromEntries(keys.map((key) => [key, from[key as keyof LibrarySettings]])) as Partial<LibrarySettings>;

	/** Saves one change: shown at once, put back if the server refuses it; «Rückgängig» restores what it replaced. */
	function commit(change: Partial<LibrarySettings>, label: string): Promise<boolean> {
		if (!settings) return Promise.resolve(false);
		const parsed = librarySettings.safeParse({ ...$state.snapshot(settings), ...change });
		if (!parsed.success) {
			if (parsed.error.issues[0]?.message === 'error.media.days') durationError = workspace.t('error.media.days');
			else toast.error(workspace.t('error.validation'));
			return Promise.resolve(false);
		}
		settings = { ...settings, ...change };
		const run = queue.then(() => persist(change, label));
		queue = run.catch(() => undefined);
		return run;
	}

	async function persist(change: Partial<LibrarySettings>, label: string): Promise<boolean> {
		const keys = Object.keys(change);
		const before = pick(confirmed!, keys);
		const saved = await workspace.run(() => workspace.mediaSettings.save(scope, { ...confirmed!, ...change }), {
			success: 'ui.ws.inline.saved',
			successParams: { field: label },
			undo: async () => {
				const restored = await workspace.mediaSettings.save(scope, { ...confirmed!, ...before });
				confirmed = restored;
				onchange?.();
				settings = { ...settings!, ...before, revision: restored.revision };
				duration = { minDays: settings.minDays, defaultDays: settings.defaultDays, maxDays: settings.maxDays };
				name = settings.displayName;
			},
		});
		if (saved) {
			confirmed = saved;
			onchange?.();
			settings = { ...settings!, revision: saved.revision };
		} else {
			settings = { ...settings!, ...before };
			if ('displayName' in change) name = settings.displayName;
		}
		return saved !== null;
	}

	function saveDuration(event: SubmitEvent) {
		event.preventDefault();
		durationError = '';
		void commit({ ...duration }, workspace.t('ui.ws.media.duration'));
	}

	onMount(() => {
		void load();
	});
</script>

{#if error}<div class="mb-3" role="alert">
		<p>{error}</p>
		<Button variant="outline" disabled={loading} onclick={load}>{workspace.t('ui.ws.media.reload')}</Button>
	</div>{/if}
{#if settings}
	<div class="grid min-w-0 items-start gap-3 xl:grid-cols-2">
		<AccordionSection
			section={{ id: 'media.settings.' + scope, icon: Library, title: workspace.t('ui.ws.module.' + scope) }}
		>
			<div class="grid gap-4">
				<FormField id="{uid}-name" label={workspace.t('ui.ws.media.display_name')}>
					<Input
						id="{uid}-name"
						maxlength={100}
						bind:value={name}
						placeholder={workspace.t('ui.ws.media.library.' + scope)}
						onchange={() => commit({ displayName: name }, workspace.t('ui.ws.media.display_name'))}
					/>
				</FormField>
				<div class="grid divide-y rounded-lg border max-md:rounded-none max-md:border-x-0">
					{#each flags as [flag, label] (flag)}<div class="px-3 py-1 max-md:px-0 max-md:py-2">
							<SwitchRow
								label={workspace.t('ui.ws.media.' + label)}
								help={workspace.t('ui.ws.media.' + label + '_hint')}
								checked={settings[flag]}
								onCheckedChange={(on) => commit({ [flag]: on }, workspace.t('ui.ws.media.' + label))}
							/>
						</div>{/each}
				</div>
				{#if settings.personalAssignments}<form class="grid min-w-0 gap-2" onsubmit={saveDuration} novalidate>
						<fieldset class="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
							<legend class="mb-2 text-sm font-medium">{workspace.t('ui.ws.media.duration')}</legend>
							{#each days as [key, label] (key)}<label class="grid min-w-0 gap-1 text-sm">
									{workspace.t('ui.ws.media.' + label)}<Input
										type="number"
										min={1}
										max={3650}
										required
										bind:value={duration[key]}
										aria-invalid={durationError ? true : undefined}
									/>
								</label>{/each}
						</fieldset>
						{#if durationError}<p class="text-destructive text-xs" role="alert">{durationError}</p>{/if}
						<Button type="submit" variant="outline" size="sm" class="justify-self-end">
							{workspace.t('ui.ws.media.duration_save')}
						</Button>
					</form>{/if}
			</div>
		</AccordionSection>
		<AccordionSection
			section={{ id: 'media.categories.' + scope, icon: Tags, title: workspace.t('ui.ws.media.categories') }}
		>
			<p class="text-muted-foreground mb-3 text-xs">{workspace.t('ui.ws.media.categories_hint')}</p>
			<MediaCategories
				categories={settings.categories}
				onchange={(categories, label) => commit({ categories }, label)}
			/>
		</AccordionSection>
		<div class="min-w-0 xl:col-span-2">
			{#key scope}<MediaStorage {scope} />{/key}
		</div>
		{#if settings.publicCatalog && workspace.session.tenantId}<Button
				variant="outline"
				class="justify-self-start"
				href={routeHash(publicRoutes.mediaCatalog(workspace.session.tenantId, scope))}
				target="_blank"
				rel="noopener noreferrer"
			>
				{workspace.t('ui.ws.videos.open_catalog')}
			</Button>{/if}
	</div>
{:else if loading}<p role="status">{workspace.t('ui.ws.booking.loading')}</p>{/if}
