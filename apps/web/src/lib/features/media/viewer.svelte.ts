import { viewerContext, type ViewerPortal } from '@clinks/contracts/media-viewer';
import { mediaViewerRepository } from '#lib/composition/media/viewer';
import { type MediaViewerRepository } from '#lib/data/media/viewer-repository';
import { forgetMediaCheckouts } from '#lib/composition/media/shop';
import { ApiError } from '#lib/data/api-error';
import { mediaNotice } from './public-language';
import type { PublicBookingLocale } from '../booking/public-locale.svelte';

export class ViewerAccessForm {
	viewer = $state<ViewerPortal | null>(null);
	challenge = $state('');
	email = $state('');
	code = $state('');
	busy = $state(false);
	#failure = $state.raw<unknown>(null);
	get error() {
		return this.#failure === null ? '' : mediaNotice(this.#failure, this.lang.t);
	}
	get invalidCode() {
		return (
			!!this.challenge && this.#failure instanceof ApiError && this.#failure.serverCode === 'error.ws.invalid_code'
		);
	}
	correctCode() {
		if (this.invalidCode) this.#failure = null;
	}
	ready = $state(false);
	repo!: MediaViewerRepository;
	constructor(
		readonly lang: PublicBookingLocale,
		readonly tenantId: string,
		readonly scope: string,
		readonly invitation?: string,
	) {}
	async act(fn: () => Promise<void>) {
		if (this.busy) return;
		this.busy = true;
		this.#failure = null;
		try {
			await fn();
		} catch (e) {
			this.#failure = e;
		} finally {
			this.busy = false;
		}
	}
	async init() {
		await this.act(async () => {
			const ctx = viewerContext.safeParse({ tenantId: this.tenantId, scope: this.scope });
			if (!ctx.success) throw new ApiError('not_found', this.lang.t('error.ws.not_found'), {}, 'error.ws.not_found');
			this.repo = await mediaViewerRepository(ctx.data, { t: this.lang.t, locale: () => this.lang.locale });
			// An existing session must explicitly accept an invitation, even on a shared device.
			if (!this.invitation) this.viewer = await this.repo.current();
			this.ready = true;
		});
	}
	async submit() {
		await this.act(async () => {
			if (this.challenge) {
				this.viewer = await this.repo.confirm(this.challenge, this.code);
				this.reset();
			} else this.challenge = (await this.repo.code(this.email, this.invitation)).id;
		});
	}
	async account() {
		await this.act(async () => {
			this.viewer = await this.repo.account(this.invitation);
			this.reset();
		});
	}
	async logout() {
		await this.act(async () => {
			await this.repo.logout();
			if (this.viewer) forgetMediaCheckouts(this.tenantId, this.scope, this.viewer.viewerId);
			this.viewer = null;
			this.reset();
		});
	}
	reset() {
		this.challenge = '';
		this.code = '';
		this.email = '';
		this.#failure = null;
	}
}
