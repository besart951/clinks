import { phoneLinkLifetimeMs, phoneConfirmationLifetimeMs } from '@clinks/domain/phone-pairing';
import type { PhoneDevices } from '../../data/account/phones.ts';
import type { QrImages } from '../../platform/types.ts';

interface PhoneLinkContext {
	phones: PhoneDevices | null;
	session: { readonly scopeVersion: number; refreshPhone(): Promise<void> };
	platform: { qr: Pick<QrImages, 'png'> };
	t(key: string): string;
	message(error: unknown): string;
}

export class PhoneLinkModel {
	devices = $state.raw<Awaited<ReturnType<PhoneDevices['status']>>['devices']>([]);
	busy = $state(false);
	confirm = $state('');
	waiting = $state(false);
	qr = $state('');
	#failure = $state('');
	#offline = $state(false);
	readonly #scope: number;
	#disposed = false;
	#poll: Promise<void> | undefined;
	#revision = 0;
	#expires: number | null = null;
	#refreshAccount = false;

	constructor(
		private readonly source: PhoneLinkContext,
		private readonly now: () => number = Date.now,
	) {
		this.#scope = source.session.scopeVersion;
	}

	get error() {
		return this.#failure || (this.#offline ? this.source.t('error.ws.offline') : '');
	}

	#current(revision: number) {
		return !this.#disposed && this.#scope === this.source.session.scopeVersion && revision === this.#revision;
	}

	#invalidate() {
		this.#poll = undefined;
		return ++this.#revision;
	}

	closeCode() {
		// Hiding the image must not cancel a revocation or a confirmation already under way.
		this.qr = '';
	}

	dispose() {
		this.#disposed = true;
		this.#invalidate();
		this.closeCode();
	}

	tick() {
		if (this.#expires !== null && this.now() >= this.#expires) this.qr = '';
		if (this.busy || !(this.waiting || this.#expires !== null || this.#refreshAccount)) return;
		return this.refresh();
	}

	refresh() {
		const { phones } = this.source;
		const revision = this.#revision;
		if (!phones || !this.#current(revision)) return;
		this.#poll ??= this.#readStatus(phones, revision).finally(() => {
			if (this.#current(revision)) this.#poll = undefined;
		});
		return this.#poll;
	}

	async #readStatus(phones: PhoneDevices, revision: number) {
		try {
			const status = await phones.status();
			if (!this.#current(revision)) return;
			const { devices, awaitingConfirmation } = status;
			const linking = this.waiting || this.#expires !== null;
			const linked = linking && devices.some((row) => !this.devices.some((d) => d.id === row.id));
			this.devices = devices;
			this.waiting = awaitingConfirmation && !linked;
			if (this.waiting || linked) this.qr = '';
			// A phone may have scanned the code at the last instant. Check once more at the end of its confirmation window.
			if (linked || (this.#expires !== null && this.now() >= this.#expires + phoneConfirmationLifetimeMs))
				this.#expires = null;
			if (linked) this.#refreshAccount = true;
			if (this.#refreshAccount) {
				await this.source.session.refreshPhone();
				if (!this.#current(revision)) return;
				this.#refreshAccount = false;
			}
			this.#offline = false;
		} catch {
			if (this.#current(revision)) this.#offline = true;
		}
	}

	async #run(operation: (phones: PhoneDevices, revision: number) => Promise<void>) {
		const { phones } = this.source;
		if (!phones || this.busy || !this.#current(this.#revision)) return;
		const revision = this.#invalidate();
		this.busy = true;
		this.#failure = '';
		this.confirm = '';
		try {
			await operation(phones, revision);
		} catch (error) {
			if (this.#current(revision)) this.#failure = this.source.message(error);
		} finally {
			if (this.#current(revision)) this.busy = false;
		}
	}

	start(password: string, code: string) {
		return this.#run(async (phones, revision) => {
			this.qr = '';
			// Establish the device list before using a recovery code. A device may
			// have been added in another browser since this view was opened.
			await this.refresh();
			if (!this.#current(revision) || this.#offline) return;
			const expires = this.now() + phoneLinkLifetimeMs;
			const token = await phones.link(password, code);
			if (!this.#current(revision)) return;
			this.waiting = false;
			this.#expires = expires;
			if (this.now() >= expires) return;
			const image = await this.source.platform.qr.png('clinks:pair:' + token, 224);
			if (this.#current(revision) && this.now() < expires) this.qr = image;
		});
	}

	revoke(id: string) {
		if (this.busy || !this.#current(this.#revision)) return;
		if (this.confirm !== id) {
			this.confirm = id;
			return;
		}
		return this.#run(async (phones, revision) => {
			await phones.revoke(id);
			if (!this.#current(revision)) return;
			this.#refreshAccount = true;
			await this.refresh();
		});
	}
}
