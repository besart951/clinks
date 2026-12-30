import {
	validateSignerSubmission,
	type ContractFieldDefinition,
	type ContractFieldValues,
	type ContractFieldValue,
} from '@clinks/domain/contracts';
import type { PublicContract, Submit } from '@clinks/contracts/contracts';
import { publicContractsRepo } from '../../composition/contracts.ts';
import { PublicContractError, type PublicContractsRepo } from '../../data/contracts/public-repository.ts';
import { PublicBookingLocale } from '../booking/public-locale.svelte';
import { saveWebFile } from '../../platform/save-file.ts';
export class GuestSigning {
	lang = new PublicBookingLocale();
	repo!: PublicContractsRepo;
	view = $state<PublicContract | null>(null);
	values = $state<ContractFieldValues>({});
	place = $state('');
	consent = $state(false);
	busy = $state(false);
	error = $state('');
	code = $state('');
	invalidCode = $state(false);
	declined = $state(false);
	until = $state(0);
	expired = $state(false);
	retry = $state.raw<Submit | null>(null);
	base = $state.raw<Blob | null>(null);
	painted = $state(false);
	get documentVisible() {
		return this.ready?.kind === 'editor' || (!!this.base && this.painted);
	}
	constructor(private token: string) {}
	get ready() {
		return this.view?.state === 'ready' ? this.view : null;
	}
	get placeField() {
		return this.ready?.fields.find((f) => f.roleKey === this.ready?.roleKey && f.type === 'place' && f.required);
	}
	get signingPlace() {
		return this.placeField ? String(this.values[this.placeField.id] ?? '').trim() : this.place.trim();
	}
	get missing() {
		return this.ready ? validateSignerSubmission(this.ready.fields, this.ready.roleKey, this.values) : [];
	}
	get required() {
		return this.ready?.fields.filter((f) => f.roleKey === this.ready?.roleKey && f.required) ?? [];
	}
	async run(fn: () => Promise<void>) {
		if (this.busy) return;
		this.busy = true;
		this.error = '';
		this.invalidCode = false;
		try {
			await fn();
		} catch (e) {
			this.error = e instanceof PublicContractError ? e.message : this.lang.t('error.ws.unavailable');
			if (e instanceof PublicContractError && [404, 410].includes(e.status)) this.clear();
			if (e instanceof PublicContractError && e.code === 'error.ws.contract_otp_required') {
				this.view = null;
				this.base = null;
				this.painted = false;
				try {
					await this.open();
				} catch {
					this.error = this.lang.t('error.ws.unavailable');
				}
			}
		} finally {
			this.busy = false;
		}
	}
	async refresh() {
		this.painted = false;
		this.base = null;
		this.view = await this.repo.view();
		if (this.ready) {
			this.lang.locale = this.ready.locale;
			if (this.ready.kind === 'pdf_overlay') this.base = await this.repo.pdf(false);
		}
	}
	async load() {
		await this.run(() => this.open());
	}
	private async open() {
		this.repo ??= await publicContractsRepo(this.token, this.lang.t, () => this.lang.locale);
		await this.refresh();
		if (this.view?.state === 'otp') {
			try {
				await this.repo.requestOtp();
			} catch (e) {
				if (!(e instanceof PublicContractError && e.status === 429)) throw e;
			}
			this.until = Date.now() + 60000;
		}
	}
	async resend() {
		await this.run(async () => {
			await this.repo.requestOtp();
			this.until = Date.now() + 60000;
		});
	}
	async verify() {
		await this.run(async () => {
			const submitted = this.code;
			try {
				await this.repo.verifyOtp(submitted);
			} catch (error) {
				if (!(error instanceof PublicContractError) || error.code !== 'error.ws.invalid_code') throw error;
				this.invalidCode = this.code === submitted;
				return;
			}
			this.code = '';
			await this.refresh();
		});
	}
	change(field: ContractFieldDefinition, v: ContractFieldValue) {
		if (!this.documentVisible || !this.ready || this.retry || field.roleKey !== this.ready.roleKey) return;
		if (v === '' || (!v && !field.required)) delete this.values[field.id];
		else this.values[field.id] = v;
	}
	reuse(field: ContractFieldDefinition) {
		const value = this.values[field.id];
		if (!value || !this.ready) return;
		for (const f of this.ready.fields)
			if (f.roleKey === field.roleKey && f.type === field.type && !this.values[f.id]) this.change(f, value);
	}
	async sign() {
		if (!this.documentVisible) return;
		if (!this.retry && (!this.ready || !this.consent || !this.signingPlace || this.missing.length)) return;
		await this.run(async () => {
			this.retry ??= { values: $state.snapshot(this.values), place: this.signingPlace, consent: true };
			try {
				const result = await this.repo.submit(this.retry);
				this.view = { state: 'signed', ...result };
				this.eraseDraft();
			} catch (e) {
				if (e instanceof PublicContractError && e.status < 500) this.retry = null;
				throw e;
			}
		});
	}
	async decline(reason: string) {
		await this.run(async () => {
			await this.repo.decline(reason);
			this.declined = true;
			this.view = null;
			this.eraseDraft();
		});
	}
	async download() {
		await this.run(async () => saveWebFile(await this.repo.pdf(true), 'vertrag.pdf'));
	}
	private eraseDraft() {
		this.values = {};
		this.place = '';
		this.consent = false;
		this.retry = null;
		this.base = null;
	}
	clear() {
		this.code = '';
		this.invalidCode = false;
		this.expired = true;
		this.view = null;
		this.eraseDraft();
	}
}
