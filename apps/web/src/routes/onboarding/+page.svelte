<script lang="ts">
	import { onMount, tick } from 'svelte';
	import HeartPulse from '@lucide/svelte/icons/heart-pulse';
	import House from '@lucide/svelte/icons/house';
	import Briefcase from '@lucide/svelte/icons/briefcase';
	import Check from '@lucide/svelte/icons/check';
	import * as Alert from '@clinks/ui/components/ui/alert';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { Switch } from '@clinks/ui/components/ui/switch';
	import { Label } from '@clinks/ui/components/ui/label';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { OnboardingModel, onboardingSteps } from '#lib/features/auth/onboarding.svelte';
	import { landingPath } from '#lib/features/auth/landing';
	import type { Industry } from '@clinks/domain/modules';
	import { navigate } from '#lib/navigation';
	import { useWorkspace } from '#lib/workspace.svelte';

	const workspace = useWorkspace();
	const model = new OnboardingModel(workspace);
	const nextLabel = $derived.by(() => {
		if (model.busy) return workspace.t('ui.loading');
		if (model.step === 'finish') return workspace.t('ui.ws.onboarding.create');
		if (model.step === 'team' && !model.inviteList.length) return workspace.t('ui.ws.onboarding.skip');
		return workspace.t('ui.ws.calendar.next');
	});
	const industries: { value: Industry; icon: typeof HeartPulse }[] = [
		{ value: 'physio', icon: HeartPulse },
		{ value: 'spitex', icon: House },
		{ value: 'services', icon: Briefcase },
	];

	onMount(async () => {
		await workspace.session.ready;
		if (workspace.session.status !== 'authenticated') await navigate(landingPath(workspace.session), { replace: true });
	});

	let stepBody: HTMLFormElement;
	async function changeStep(forward: boolean) {
		if (forward) model.next();
		else model.back();
		await tick();
		stepBody
			.querySelector<HTMLElement>(
				'input, textarea, [aria-pressed="true"], [role="switch"], button:not([type="submit"])',
			)
			?.focus();
	}
	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!model.canContinue || model.busy) return;
		if (model.step === 'finish') void finish();
		else void changeStep(true);
	}

	async function finish() {
		if (await model.finish()) await navigate('/dashboard');
	}
</script>

<AuthShell
	title={workspace.t(`ui.ws.onboarding.title_${model.step}`)}
	description={workspace.t('ui.ws.onboarding.step', { current: model.index + 1, total: onboardingSteps.length })}
>
	<ol class="flex gap-1" aria-hidden="true">
		{#each onboardingSteps as step, index (step)}<li
				class="h-1 flex-1 rounded-full {index <= model.index ? 'bg-primary' : 'bg-muted'}"
			></li>{/each}
	</ol>
	<form bind:this={stepBody} class="space-y-4 wrap-anywhere" onsubmit={submit} novalidate>
		{#if model.error}<Alert.Root variant="destructive">
				<Alert.Description>{model.error}</Alert.Description>
			</Alert.Root>{/if}
		{#if model.step === 'company'}
			<FormField
				id="ob-company"
				label={workspace.t('ui.tenant_name')}
				feedback={{ hint: workspace.t('ui.tenant_name_help') }}
			>
				<Input id="ob-company" bind:value={model.companyName} autofocus />
			</FormField>
		{:else if model.step === 'industry'}
			<fieldset class="grid gap-2">
				<legend class="sr-only">{workspace.t('ui.ws.onboarding.title_industry')}</legend>
				{#each industries as industry (industry.value)}
					<button
						type="button"
						class="focus-visible:ring-ring flex min-w-0 items-center gap-3 rounded-lg border p-3 text-left text-sm hover:bg-muted/60 focus-visible:ring-2 aria-pressed:border-foreground aria-pressed:bg-muted"
						aria-pressed={model.industry === industry.value}
						onclick={() => model.chooseIndustry(industry.value)}
					>
						<industry.icon class="size-5 shrink-0" aria-hidden="true" />
						<span>
							<span class="block font-medium">{workspace.t(`ui.ws.onboarding.industry_${industry.value}`)}</span><span
								class="text-muted-foreground"
							>
								{workspace.t(`ui.ws.onboarding.industry_${industry.value}_text`)}
							</span>
						</span>
						{#if model.industry === industry.value}<Check class="ms-auto size-4 shrink-0" aria-hidden="true" />{/if}
					</button>
				{/each}
			</fieldset>
		{:else if model.step === 'modules'}
			<p class="text-muted-foreground text-sm">{workspace.t('ui.ws.onboarding.modules_text')}</p>
			<ul class="grid gap-2 sm:grid-cols-2">
				{#each model.optionalModules as module (module)}
					<li>
						<button
							type="button"
							class="flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm aria-pressed:border-foreground aria-pressed:bg-muted"
							aria-pressed={model.modules.includes(module)}
							onclick={() => model.toggleModule(module)}
						>
							{#if model.modules.includes(module)}<Check class="size-4" />{:else}<span class="size-4"
								></span>{/if}{workspace.t(`ui.ws.module.${module}`)}
						</button>
					</li>
				{/each}
			</ul>
		{:else if model.step === 'team'}
			<FormField
				id="ob-invites"
				label={workspace.t('ui.ws.onboarding.invites')}
				feedback={{
					hint: workspace.t('ui.ws.onboarding.invites_hint'),
					error: model.canContinue ? undefined : workspace.t('error.ws.invalid_email'),
				}}
			>
				<Textarea
					id="ob-invites"
					rows={4}
					bind:value={model.invites}
					placeholder={workspace.t('ui.ws.onboarding.invites_examples')}
				/>
			</FormField>
		{:else}
			<div class="bg-muted/50 flex items-center justify-between gap-4 rounded-lg border p-3">
				<Label for="ob-demo" class="flex-col items-start gap-1">
					<span>{workspace.t('ui.ws.onboarding.demo')}</span><span class="text-muted-foreground font-normal">
						{workspace.t('ui.ws.onboarding.demo_text')}
					</span>
				</Label>
				<Switch id="ob-demo" bind:checked={model.demoData} />
			</div>
			<p class="text-muted-foreground text-sm">
				{workspace.t('ui.ws.onboarding.summary', {
					name: model.companyName,
					modules: model.modules.length,
					invites: model.inviteList.length,
				})}
			</p>
		{/if}
		<div class="flex flex-wrap gap-2">
			{#if model.index > 0}<Button
					type="button"
					variant="outline"
					disabled={model.busy}
					onclick={() => changeStep(false)}
				>
					{workspace.t('ui.ws.calendar.previous')}
				</Button>{/if}
			<Button type="submit" class="h-auto min-h-9 flex-1 whitespace-normal" disabled={!model.canContinue || model.busy}>
				{nextLabel}
			</Button>
		</div>
	</form>
</AuthShell>
