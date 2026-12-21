<script lang="ts">
	import { untrack } from 'svelte';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Textarea } from '@clinks/ui/components/ui/textarea';
	import { vacationConflict } from '@clinks/domain/vacations';
	import { useWorkspace } from '#lib/workspace.svelte';
	import type { Vacations } from '#lib/features/time/vacations.svelte';
	import FormField from '../common/FormField.svelte';
	import Choice from '../common/Choice.svelte';
	import ToggleChoice from '../common/ToggleChoice.svelte';
	let { plan }: { plan: Vacations } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	const label = (key: Parameters<Vacations['label']>[0]) => plan.label(key);
	const initial = untrack(() => (plan.today.startsWith(plan.month.slice(0, 7)) ? plan.today : plan.month));
	let form = $state({ startsOn: initial, endsOn: initial, startsPm: false, endsAm: false, note: '' });
	let busy = $state(false),
		error = $state(''),
		warning = $state<{ key: string; count: number }>();
	const row = $derived(plan.current);
	const input = $derived({ ...form, userId: row?.id });
	const key = $derived(JSON.stringify(input));
	const days = $derived(row ? plan.dates(row.id, form) : []);
	const issue = $derived.by(() => {
		const mine = (entry: { userId: string }) => entry.userId === row?.id;
		if (
			plan.data?.requests.some(
				(r) =>
					mine(r) &&
					['pending', 'approved'].includes(r.status) &&
					r.startsOn <= form.endsOn &&
					r.endsOn >= form.startsOn,
			)
		)
			return 'error.ws.vacation.occupied';
		return vacationConflict(
			days,
			plan.data?.days.filter(mine) ?? [],
			plan.data?.weeks.filter(mine) ?? [],
			plan.data?.blocks.filter(mine) ?? [],
		);
	});
	const preview = $derived(
		[...new Set(days.map((d) => Number(d.date.slice(0, 4))))].map((year) => {
			const amount = days
				.filter((d) => d.date.startsWith(year + '-'))
				.reduce((total, d) => total + (d.half ? 0.5 : 1), 0);
			return { year, amount, left: row ? plan.account(row.id, year).left - amount : 0 };
		}),
	);
	const same = $derived(form.startsOn === form.endsOn);
	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!row || busy || issue) return;
		const data = { ...form, userId: row.id };
		const submitted = key;
		busy = true;
		error = '';
		try {
			if (plan.canApprove) {
				const result = await workspace.vacations({
					action: 'direct',
					input: data,
					confirm: warning?.key === submitted,
				});
				if (!result.saved) {
					warning = { key: submitted, count: result.conflicts };
					return;
				}
			} else
				await workspace.api.vacationRequests.create({
					...data,
					status: 'pending',
					reason: '',
					decidedBy: null,
					decidedAt: null,
				});
			plan.month = data.startsOn.slice(0, 7) + '-01';
			plan.close();
		} catch (e) {
			error = workspace.message(e);
		} finally {
			busy = false;
		}
	}
</script>

<form class="grid min-w-0 grid-cols-1 gap-4" onsubmit={save}>
	{#if plan.canApprove}
		<FormField id={uid + '-person'} label={label('person')}>
			<Choice
				id={uid + '-person'}
				value={row?.id}
				options={plan.rows.map((r) => ({ label: r.name, value: r.id }))}
				onchange={(id) => (plan.selected = plan.rows.find((r) => r.id === id)?.id)}
			/>
		</FormField>
	{/if}
	<div class="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
		<FormField id={uid + '-from'} label={label('from')}>
			<Input
				id={uid + '-from'}
				type="date"
				min="2000-01-01"
				max="2100-12-31"
				required
				value={form.startsOn}
				oninput={(e) => {
					const value = e.currentTarget.value;
					if (same || form.endsOn < value) form.endsOn = value;
					form.startsOn = value;
					if (same && form.startsPm) form.endsAm = false;
				}}
			/>
		</FormField>
		<FormField id={uid + '-to'} label={label('until')}>
			<Input
				id={uid + '-to'}
				type="date"
				required
				min={form.startsOn}
				max="2100-12-31"
				value={form.endsOn}
				oninput={(e) => {
					form.endsOn = e.currentTarget.value;
					if (same && form.startsPm) form.endsAm = false;
				}}
			/>
		</FormField>
	</div>
	{#if same}
		<ToggleChoice
			choice={{
				id: uid + '-part',
				quiet: true,
				label: label('day'),
				look: 'segmented',
				options: (['full', 'am', 'pm'] as const).map((value) => ({ value, label: label(value) })),
			}}
			value={form.startsPm ? 'pm' : form.endsAm ? 'am' : 'full'}
			onchange={(v) => {
				form.startsPm = v === 'pm';
				form.endsAm = v === 'am';
			}}
		/>
	{:else}
		<div class="flex flex-wrap gap-2">
			<ToggleChoice
				choice={{
					id: uid + '-start',
					label: label('from'),
					quiet: true,
					look: 'segmented',
					options: [
						{ value: 'full', label: label('full') },
						{ value: 'pm', label: label('starts_pm') },
					],
				}}
				value={form.startsPm ? 'pm' : 'full'}
				onchange={(v) => (form.startsPm = v === 'pm')}
			/>
			<ToggleChoice
				choice={{
					id: uid + '-end',
					label: label('until'),
					quiet: true,
					look: 'segmented',
					options: [
						{ value: 'full', label: label('full') },
						{ value: 'am', label: label('ends_am') },
					],
				}}
				value={form.endsAm ? 'am' : 'full'}
				onchange={(v) => (form.endsAm = v === 'am')}
			/>
		</div>
	{/if}
	<FormField id={uid + '-note'} label={label('note')}>
		<Textarea id={uid + '-note'} maxlength={500} bind:value={form.note} />
	</FormField>
	<div class="bg-muted grid gap-1 rounded-xl p-3 tabular-nums" aria-live="polite">
		{#if issue}{workspace.t(issue)}{:else}
			{#each preview as item (item.year)}
				<p class={item.left < 0 ? 'text-destructive' : ''}>
					{item.year} · {workspace.t('ui.ws.vacation.preview', {
						days: workspace.i18n.number(item.amount),
						left: workspace.i18n.number(item.left),
					})}
				</p>
			{/each}
		{/if}
	</div>
	{#if warning?.key === key}<p role="alert">{workspace.t('ui.ws.vacation.conflicts', { count: warning.count })}</p>{/if}
	{#if error}<p class="text-destructive" role="alert">{error}</p>{/if}
	<div class="flex flex-wrap justify-end gap-2">
		<Button type="button" variant="outline" onclick={() => plan.close()}>{label('close')}</Button>
		<Button type="submit" disabled={busy || !!issue}>
			{label(warning?.key === key ? 'confirm' : plan.canApprove ? 'new' : 'request')}
		</Button>
	</div>
</form>
