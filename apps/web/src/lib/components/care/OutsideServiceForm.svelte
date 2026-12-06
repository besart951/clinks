<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import { klvCategories } from '@clinks/domain/care-services';
	import { Button } from '@clinks/ui/components/ui/button';
	import { Input } from '@clinks/ui/components/ui/input';
	import Choice from '#lib/components/common/Choice.svelte';
	import FormField from '#lib/components/common/FormField.svelte';
	import { klvCategoryLabels } from '#lib/features/care/care-services.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';

	/** A service done beyond the order: its category and what it was. */
	let {
		disabled,
		onadd,
	}: { disabled: boolean; onadd: (input: { category: string; activity: string }) => Promise<void> | void } = $props();
	const workspace = useWorkspace();
	const uid = $props.id();
	let category = $state('b'),
		activity = $state('');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!activity.trim()) return;
		await onadd({ category, activity });
		activity = '';
	}
</script>

<form class="mt-3 grid gap-3 @sm:grid-cols-2" onsubmit={submit}>
	<FormField id="{uid}-cat" label={workspace.t('ui.ws.care.category')}>
		<Choice
			id="{uid}-cat"
			bind:value={category}
			options={klvCategories.map((value) => ({ value, label: workspace.t(klvCategoryLabels[value]) }))}
		/>
	</FormField>
	<FormField id="{uid}-act" label={workspace.t('ui.ws.care.activity')}>
		<Input id="{uid}-act" bind:value={activity} autocomplete="off" />
	</FormField>
	<Button type="submit" variant="outline" class="justify-self-start" disabled={disabled || !activity.trim()}>
		<Plus class="size-4" />{workspace.t('ui.ws.care.outside_add')}
	</Button>
</form>
