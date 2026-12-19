<script lang="ts">
	import { holdInput } from '@clinks/contracts/booking';
	import type { BookingJourney } from '#lib/features/booking/journey.svelte';
	let { model: m }: { model: BookingJourney } = $props();
	const id = $props.id();
	const fields = [
		['firstName', 'first_name', 'given-name'],
		['lastName', 'last_name', 'family-name'],
		['email', 'email', 'email'],
		['phone', 'phone', 'tel'],
		['street', 'street', 'address-line1'],
		['houseNumber', 'house_number', 'address-line2'],
		['zip', 'zip', 'postal-code'],
		['city', 'city', 'address-level2'],
	] as const;
	let errors = $state<Record<string, string>>({});
	let note = $state('');
	function error(field: HTMLInputElement) {
		if (field.name) errors[field.name] = field.validity.valid ? '' : m.lang.t('ui.ws.booking.invalid_field');
	}
	function submit(event: SubmitEvent) {
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const data = new FormData(form);
		const read = (k: string) => String(data.get(k) ?? '').trim();
		const input = {
			firstName: read('firstName'),
			lastName: read('lastName'),
			email: read('email'),
			phone: read('phone'),
			address: { street: read('street'), houseNumber: read('houseNumber'), zip: read('zip'), city: read('city') },
			website: read('website'),
			privacyAccepted: data.has('privacy'),
			cancellationPolicyAccepted: data.has('policy'),
			birthday: read('birthday') || undefined,
			note: note.trim(),
			payerKind: read('payerKind') || undefined,
			hasPrescription: read('hasPrescription') || undefined,
		};
		const res = holdInput.safeParse({
			...input,
			typeId: m.typeId,
			slots: m.chosen.map(({ assigneeId, startsAt }) => ({ assigneeId, startsAt })),
		});
		errors = {};
		for (const control of form.elements)
			if (control instanceof HTMLInputElement && !control.validity.valid) error(control);
		if (!res.success)
			for (const issue of res.error.issues) {
				const key = String(issue.path.at(-1));
				errors[{ privacyAccepted: 'privacy', cancellationPolicyAccepted: 'policy' }[key] ?? key] =
					m.lang.t('ui.ws.booking.invalid_field');
			}
		if (!res.success || !form.checkValidity()) {
			const first = Array.from(form.elements).find((el) => el instanceof HTMLInputElement && errors[el.name]);
			if (first instanceof HTMLInputElement) first.focus();
			return;
		}
		void m.reserve(res.data);
	}
</script>

<form class="booking-form" novalidate onsubmit={submit}>
	<div class="booking-fields">
		{#each fields as [field, key, autocomplete] (field)}<label>
				<span id={id + 'label-' + field}>{m.lang.t('ui.ws.booking.' + key)}</span><input
					aria-labelledby={id + 'label-' + field}
					name={field}
					type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
					required
					{autocomplete}
					maxlength={field === 'email' ? 254 : field === 'houseNumber' ? 20 : field === 'zip' ? 16 : 100}
					aria-invalid={!!errors[field]}
					aria-describedby={errors[field] ? id + field : undefined}
					onblur={(e) => error(e.currentTarget)}
				/>{#if errors[field]}<small id={id + field}>{errors[field]}</small>{/if}
			</label>{/each}
		<label>
			<span id={id + 'label-birthday'}>
				{m.lang.t('ui.ws.booking.birthday')}{m.info?.practice.requireBirthday
					? ''
					: ' (' + m.lang.t('ui.ws.booking.optional') + ')'}
			</span><input
				aria-labelledby={id + 'label-birthday'}
				name="birthday"
				type="date"
				autocomplete="bday"
				required={m.info?.practice.requireBirthday}
				aria-invalid={!!errors.birthday}
				aria-describedby={errors.birthday ? id + 'birthday' : undefined}
				onblur={(e) => error(e.currentTarget)}
			/>{#if errors.birthday}<small id={id + 'birthday'}>{errors.birthday}</small>{/if}
		</label>
		<label>
			{m.lang.t('ui.ws.booking.prescription')}<select name="hasPrescription">
				<option value="">—</option>{#each ['yes', 'no', 'self_payer'] as opt (opt)}<option value={opt}>
						{m.lang.t('ui.ws.booking.' + opt)}
					</option>{/each}
			</select>
		</label>
		<label>
			{m.lang.t('ui.ws.booking.payer')}<select name="payerKind">
				<option value="">—</option>{#each ['kvg', 'uvg', 'self_payer'] as opt (opt)}<option value={opt}>
						{m.lang.t('ui.ws.booking.' + opt)}
					</option>{/each}
			</select>
		</label>
	</div>
	<label>
		{m.lang.t('ui.ws.booking.note')}<textarea bind:value={note} maxlength="300" aria-describedby={id + 'note'}
		></textarea>
	</label>
	<p class="hint" id={id + 'note'}>{m.lang.t('ui.ws.booking.no_diagnoses')} · {note.length}/300</p>
	<div hidden aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off" /></div>
	{#if m.info?.practice.privacyPolicyUrl}<a
			href={m.info.practice.privacyPolicyUrl}
			target="_blank"
			rel="noopener noreferrer"
		>
			{m.lang.t('ui.ws.booking.privacy_link')}
		</a>{/if}
	<label class="check">
		<input
			name="privacy"
			type="checkbox"
			required
			aria-invalid={!!errors.privacy}
			aria-describedby={errors.privacy ? id + 'privacy' : undefined}
		/>{m.lang.t('ui.ws.booking.privacy_agree')}
	</label>{#if errors.privacy}<small id={id + 'privacy'}>{errors.privacy}</small>{/if}
	{#if m.info?.practice.cancellationPolicyText}<p>{m.info.practice.cancellationPolicyText}</p>{/if}
	<label class="check">
		<input
			name="policy"
			type="checkbox"
			required
			aria-invalid={!!errors.policy}
			aria-describedby={errors.policy ? id + 'policy' : undefined}
		/>{m.lang.t('ui.ws.booking.policy_agree')}
	</label>{#if errors.policy}<small id={id + 'policy'}>{errors.policy}</small>{/if}
	<button class="primary" type="submit" disabled={m.busy}>{m.lang.t('ui.ws.booking.send_code')}</button>
</form>
