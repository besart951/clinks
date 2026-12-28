<script lang="ts">
	import ReminderSettings from '#lib/components/settings/ReminderSettings.svelte';
	import Upload from '@lucide/svelte/icons/upload';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button } from '@clinks/ui/components/ui/button';
	import ModuleGate from '#lib/components/shell/ModuleGate.svelte';
	import AttributeList from '#lib/components/kit/AttributeList.svelte';
	import AccordionSection from '#lib/components/kit/AccordionSection.svelte';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import PageHeader from '#lib/components/common/PageHeader.svelte';
	import Building from '@lucide/svelte/icons/building';
	import Palette from '@lucide/svelte/icons/palette';
	import Receipt from '@lucide/svelte/icons/receipt';
	import Bell from '@lucide/svelte/icons/bell';
	import Globe from '@lucide/svelte/icons/globe';

	import { CompanySettingsModel } from '#lib/features/settings/settings.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import { navigate } from '#lib/navigation';
	import { onMount } from 'svelte';

	const workspace = useWorkspace();
	const session = workspace.session;
	const model = new CompanySettingsModel(workspace);
	// The company is for administrators; everyone else starts in the settings with their own profile.
	onMount(() => {
		if (!session.can('settings.manage')) void navigate('/settings/profile', { replace: true });
	});
	let logoInput: HTMLInputElement;
</script>

<svelte:head><title>{workspace.t('ui.ws.settings.company')} · CLinks</title></svelte:head>

<ModuleGate permission="settings.manage">
	<PageHeader title={workspace.t('ui.ws.settings.company')} about={workspace.t('ui.ws.settings.company_inline_text')} />
	{#if session.tenant}
		{@const tenant = session.tenant}
		<div class="@container">
			<div class="grid items-start gap-3 @min-[50rem]:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
				<div class="grid min-w-0 gap-3">
					<AccordionSection
						section={{ id: 'settings.company_data', icon: Building, title: workspace.t('ui.ws.settings.company_data') }}
					>
						{#snippet tools()}<Toggletip
								label={workspace.t('ui.ws.help.about', { topic: workspace.t('ui.ws.settings.company_data') })}
							>
								{workspace.t('ui.ws.settings.company_text')}
							</Toggletip>{/snippet}
						<AttributeList
							list={{ fields: model.fields(tenant) }}
							onsave={(field, value) => model.saveField(field, value)}
						/>
					</AccordionSection>

					<AccordionSection
						section={{ id: 'settings.appearance', icon: Palette, title: workspace.t('ui.ws.settings.appearance') }}
					>
						{#snippet tools()}<Toggletip
								label={workspace.t('ui.ws.help.about', { topic: workspace.t('ui.ws.settings.appearance') })}
							>
								{workspace.t('ui.ws.settings.appearance_text')}
							</Toggletip>{/snippet}
						<div class="flex flex-wrap items-center gap-3 px-1">
							<div
								class="grid size-14 place-items-center overflow-hidden rounded-xl border"
								style:background-color={tenant.logoDataUrl ? undefined : tenant.brandColor}
							>
								{#if tenant.logoDataUrl}<img src={tenant.logoDataUrl} alt="" class="size-full object-cover" />{/if}
							</div>
							<div class="flex flex-wrap gap-2">
								<input
									bind:this={logoInput}
									type="file"
									accept="image/*"
									hidden
									onchange={(event) => model.setLogo(event.currentTarget.files?.[0])}
								/>
								<Button variant="outline" size="sm" onclick={() => logoInput.click()}>
									<Upload class="size-4" />{workspace.t('ui.ws.settings.logo')}
								</Button>
								{#if tenant.logoDataUrl}<Button variant="ghost" size="sm" onclick={() => model.removeLogo()}>
										<Trash2 class="size-4" />{workspace.t('ui.ws.settings.remove_logo')}
									</Button>{/if}
							</div>
							<label
								class="touch-target hover:bg-accent ml-auto flex h-8 items-center gap-2 rounded-md px-2 text-[13px]"
							>
								<span class="text-muted-foreground">{workspace.t('ui.ws.settings.brand_color')}</span>
								<input
									type="color"
									class="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
									value={tenant.brandColor}
									onchange={(event) => model.setBrandColor(event.currentTarget.value)}
								/>
								<span class="font-mono text-xs">{tenant.brandColor}</span>
							</label>
						</div>
					</AccordionSection>
				</div>
				<div class="grid min-w-0 gap-3">
					{#if session.hasModule('finance')}
						<AccordionSection
							section={{ id: 'settings.invoicing', icon: Receipt, title: workspace.t('ui.ws.settings.invoicing') }}
						>
							{#snippet tools()}<Toggletip
									label={workspace.t('ui.ws.help.about', { topic: workspace.t('ui.ws.settings.invoicing') })}
								>
									{workspace.t('ui.ws.settings.invoicing_text')}
								</Toggletip>{/snippet}
							<AttributeList
								list={{ fields: model.invoiceFields(tenant) }}
								onsave={(field, value) => model.saveField(field, value)}
							/>
						</AccordionSection>
						<AccordionSection
							section={{ id: 'settings.reminders', icon: Bell, title: workspace.t('ui.ws.settings.reminders') }}
						>
							{#snippet tools()}<Toggletip
									label={workspace.t('ui.ws.help.about', { topic: workspace.t('ui.ws.settings.reminders') })}
								>
									{workspace.t('ui.ws.settings.reminders_text')}
								</Toggletip>{/snippet}
							<ReminderSettings settings={tenant.invoiceSettings} {model} />
						</AccordionSection>
					{/if}
					<AccordionSection
						section={{ id: 'settings.regional', icon: Globe, title: workspace.t('ui.ws.settings.regional') }}
					>
						{#snippet tools()}<Toggletip
								label={workspace.t('ui.ws.help.about', { topic: workspace.t('ui.ws.settings.regional') })}
							>
								{workspace.t('ui.ws.settings.regional_text')}
							</Toggletip>{/snippet}
						<AttributeList
							list={{ fields: model.regionalFields(tenant) }}
							onsave={(field, value) => model.saveField(field, value)}
						/>
					</AccordionSection>
				</div>
			</div>
		</div>
	{/if}
</ModuleGate>

<style>
	/* Keep the full IBAN beside its copy and edit buttons when the settings navigation is visible. */
	@media (width >= 48rem) {
		@container (width < 31rem) {
			:global([data-section='settings.company_data'] [data-inline-field]) {
				grid-template-columns: minmax(0, 1fr) 1.5rem;
				row-gap: 0;
			}
			:global([data-section='settings.company_data'] [data-inline-field] > :first-child) {
				grid-column: 1/-1;
				padding-block: 0.35rem 0;
			}
		}
	}
</style>
