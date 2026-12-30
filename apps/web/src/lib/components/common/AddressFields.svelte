<!--
	Street and number · postal code and city, the same in every address form. A Swiss or Liechtenstein postal code
	fills in its place (Amtliches Ortschaftenverzeichnis, loaded with the first address form); a code with several
	places offers them to choose. A code the directory does not list is pointed out once the field is left, but
	not refused: P.O. box and company codes are not in the directory.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { Input } from '@clinks/ui/components/ui/input';
	import { Button } from '@clinks/ui/components/ui/button';
	import Toggletip from '@clinks/ui/kit/Toggletip.svelte';
	import { suggestedValue } from '@clinks/ui/kit/inline-edit';
	import type { Address } from '@clinks/domain/address';
	import { isDomesticAddress } from '@clinks/domain/address';
	import { swissPlaces } from '#lib/features/address/places.svelte';
	import { useWorkspace } from '#lib/workspace.svelte';
	import FormField from './FormField.svelte';

	type Part = 'street' | 'houseNumber' | 'zip' | 'city';

	let {
		address = $bindable(),
		id,
		errors = {},
		onedit,
	}: {
		address: Pick<Address, Part | 'country'>;
		/** Prefix of the inputs' ids, e.g. «c» for «c-street». */
		id: string;
		/** Problems the form found on saving. */
		errors?: Partial<Record<'street' | 'zip', string | null>>;
		/** After a part changed, e.g. to clear the form's error for it. */
		onedit?: (part: Part) => void;
	} = $props();

	const workspace = useWorkspace();
	void swissPlaces.load();
	// What the postal code filled in, and the last complete code: a city that was filled in or belongs to that code
	// follows a new code; a city the person typed stays.
	let filled: string | null = null;
	let lastCode = untrack(() => address.zip);
	let left = $state(false);

	const domestic = $derived(isDomesticAddress(address.country));
	const places = $derived(swissPlaces.of(address.zip, address.country));
	// Offered while the city is not one of them: several places, or the only one before the directory had loaded.
	const choices = $derived(places && !places.includes(address.city.trim()) ? places : []);
	const zipMessage = $derived(
		errors.zip ||
			(left && swissPlaces.unknown(address.zip, address.country)
				? workspace.t('ui.ws.address.zip_unknown', { zip: address.zip.trim() })
				: ''),
	);

	function zipInput() {
		left = false;
		onedit?.('zip');
		suggest();
		// Typed before the directory was there: suggest once it arrives.
		void swissPlaces.pending()?.then(suggest);
	}

	function suggest() {
		const places = swissPlaces.of(address.zip, address.country);
		const current = address.city.trim();
		const previous = filled ?? (swissPlaces.of(lastCode, address.country)?.includes(current) ? current : null);
		if (places) lastCode = address.zip;
		const city = suggestedValue(places, current, previous);
		if (city !== null) {
			address.city = city;
			filled = city || null;
			onedit?.('city');
		}
	}

	function choose(place: string) {
		address.city = place;
		filled = place;
		onedit?.('city');
	}
</script>

<div class="grid gap-3">
	<div class="grid grid-cols-[minmax(0,1fr)_5rem] items-start gap-3">
		<FormField
			id="{id}-street"
			label={workspace.t('ui.ws.field.street')}
			feedback={{ error: errors.street ?? undefined }}
		>
			<Input
				id="{id}-street"
				bind:value={address.street}
				maxlength={200}
				autocomplete="off"
				aria-invalid={!!errors.street}
				aria-describedby={errors.street ? `${id}-street-error` : undefined}
				oninput={() => onedit?.('street')}
			/>
		</FormField>
		<FormField id="{id}-house-number" label={workspace.t('ui.ws.field.house_number')}>
			<Input
				id="{id}-house-number"
				bind:value={address.houseNumber}
				maxlength={20}
				autocomplete="off"
				oninput={() => onedit?.('houseNumber')}
			/>
		</FormField>
	</div>
	<div class="grid grid-cols-[6rem_minmax(0,1fr)] items-start gap-3">
		<FormField id="{id}-zip" label={workspace.t('ui.ws.field.zip')} feedback={{ error: zipMessage || undefined }}>
			<Input
				id="{id}-zip"
				bind:value={address.zip}
				maxlength={16}
				inputmode={domestic ? 'numeric' : 'text'}
				autocomplete="off"
				aria-invalid={!!errors.zip}
				aria-describedby={zipMessage ? `${id}-zip-error` : undefined}
				oninput={zipInput}
				onblur={() => (left = true)}
			/>
		</FormField>
		<FormField id="{id}-city" label={workspace.t('ui.ws.field.city')}>
			<Input
				id="{id}-city"
				bind:value={address.city}
				maxlength={120}
				autocomplete="off"
				oninput={() => onedit?.('city')}
			/>
		</FormField>
	</div>
	{#if choices.length > 0}
		{@const label = workspace.t('ui.ws.address.places_for', { zip: address.zip.trim() })}
		<div class="-mt-1 flex flex-wrap items-center gap-1.5" role="group" aria-label={label}>
			<span class="text-muted-foreground text-xs">{label}</span>
			{#each choices as place (place)}
				<Button type="button" variant="outline" size="xs" onclick={() => choose(place)}>{place}</Button>
			{/each}
			<Toggletip label={workspace.t('ui.ws.address.source_about')}>
				{workspace.t('ui.ws.address.source_text')}
				{swissPlaces.source}
			</Toggletip>
		</div>
	{/if}
</div>
