import { SvelteMap } from 'svelte/reactivity';
import type { PlaylistUpload } from './playlist-upload.svelte.ts';
import { newId } from '@clinks/domain/ids';
import {
	identifyEntries,
	newEditorialDraft,
	type EditorialRecord,
	type EditorialDetails,
	type PlaylistEntry,
} from '@clinks/contracts/media-editorial';
import { ApiError } from '../../data/api-error.ts';
import type { MediaEditorialRepository } from '../../data/media-editorial.ts';
import { EditorialCopy } from './editorial-copy.svelte.ts';

type SaveApi = Pick<MediaEditorialRepository, 'get' | 'save' | 'publish'>;
// One queue per playlist, owned by the keyed workspace (tenant, user and scope).
export class PlaylistDraft {
	readonly uploads = new SvelteMap<string, PlaylistUpload>();
	readonly id: string;
	readonly copy: EditorialCopy;
	draft = $state<EditorialDetails>(newEditorialDraft());
	record = $state.raw<EditorialRecord | null>(null);
	selected = $state<string>();
	conflict = $state.raw<EditorialRecord>();
	error = $state('');
	saving = $state(false);
	publishing = $state(false);
	dirty = $state(false);
	private timer?: ReturnType<typeof setTimeout>;
	private pending?: Promise<void>;
	private changes = 0;
	private releasing = false;
	constructor(
		private api: SaveApi,
		private describe: (e: unknown) => string,
		record: EditorialRecord | null = null,
	) {
		this.id = record?.id ?? newId<string>();
		this.record = record;
		if (record) this.draft = structuredClone($state.snapshot(record.draft));
		identifyEntries(this.draft, () => newId<string>());
		this.selected = this.draft.entries[0]?.entryId;
		this.copy = new EditorialCopy(() => this.draft);
	}
	get active() {
		return this.draft.entries.find((e) => e.entryId === this.selected);
	}
	add(mediaVersionId: string, pendingTitle?: string) {
		const entry = {
			entryId: newId<string>(),
			mediaVersionId,
			...(pendingTitle ? { pendingTitle } : {}),
			repetitions: 1,
			pauseSeconds: 0,
		};
		this.draft.entries.push(entry);
		this.selected = entry.entryId;
		this.changed();
		return entry.entryId;
	}
	remove(entry: PlaylistEntry) {
		const i = this.draft.entries.indexOf(entry);
		if (i < 0) return;
		this.draft.entries.splice(i, 1);
		if (entry.entryId) {
			this.uploads.get(entry.entryId)?.cancel();
			this.uploads.delete(entry.entryId);
		}
		if (this.selected === entry.entryId) this.selected = (this.draft.entries[i] ?? this.draft.entries.at(-1))?.entryId;
		this.changed();
	}
	changed() {
		this.dirty = true;
		this.changes++;
		clearTimeout(this.timer);
		if (!this.conflict) this.timer = setTimeout(() => void this.flush(), 450);
	}
	async flush() {
		clearTimeout(this.timer);
		if (this.pending) await this.pending;
		if (this.releasing || !this.dirty || this.conflict || !this.draft.title.trim() || this.pending) return;
		this.pending = this.write().finally(() => {
			this.pending = undefined;
		});
		await this.pending;
	}
	private async write() {
		this.saving = true;
		this.error = '';
		try {
			while (this.dirty && this.draft.title.trim()) {
				const seq = this.changes;
				const saved = await this.api.save(
					'physio',
					'playlist',
					this.id,
					this.record?.revision ?? 0,
					$state.snapshot(this.draft),
				);
				this.record = saved;
				this.dirty = seq !== this.changes;
			}
		} catch (e) {
			this.error = this.describe(e);
			if (e instanceof ApiError && e.code === 'conflict') {
				try {
					this.conflict = await this.api.get('physio', 'playlist', this.id);
				} catch (reason) {
					this.error = this.describe(reason);
				}
			}
		} finally {
			this.saving = false;
		}
	}
	resolve(keepLocal: boolean) {
		const other = this.conflict;
		if (!other) return;
		this.record = other;
		this.conflict = undefined;
		this.error = '';
		if (keepLocal) {
			this.changed();
			return;
		}
		this.draft = structuredClone(other.draft);
		identifyEntries(this.draft, () => newId<string>());
		this.selected = this.draft.entries[0]?.entryId;
		this.dirty = false;
	}
	async publish() {
		if (this.publishing) return;
		this.publishing = true;
		try {
			await this.flush();
			if (this.dirty || !this.record || this.conflict || this.saving) return;
			// No autosave may race the revision increment while publication is in flight.
			this.releasing = true;
			this.record = await this.api.publish('physio', 'playlist', this.id, this.record.revision);
			for (const entry of this.draft.entries) {
				const resolved = this.record.draft.entries.find((e) => e.entryId === entry.entryId);
				if (resolved && entry.pendingTitle) {
					entry.mediaVersionId = resolved.mediaVersionId;
					delete entry.pendingTitle;
				}
			}
			this.error = '';
			return this.record;
		} catch (e) {
			this.error = this.describe(e);
			return;
		} finally {
			const saveLater = this.releasing && this.dirty;
			this.releasing = false;
			this.publishing = false;
			if (saveLater) void this.flush();
		}
	}
	dispose() {
		for (const upload of this.uploads.values()) upload.cancel();
		clearTimeout(this.timer);
	}
}
