import {
	templateInput,
	versionInput,
	type TemplateInput,
	type VersionInput,
	type TemplateDto,
} from '@clinks/contracts/contracts';
import { newId } from '@clinks/domain/ids';
import { receiptUncertain, type ContractRepos } from '../../data/contracts/repositories.ts';
import { ApiError } from '../../data/api-error.ts';
import { sessionScope, type ScopedSource } from '../../data/session-scope.ts';

type Origin = Pick<TemplateDto, 'id' | 'revision' | 'currentVersionId'>;
type TemplateWriter = Pick<ContractRepos['contractTemplatesRepo'], 'create' | 'patch' | 'version' | 'get'>;
type Submission = {
	stamp: string;
	meta: TemplateInput;
	version: VersionInput;
	file?: Blob;
	createId: string;
	versionId: string;
	metadataSaved?: boolean;
	publishedId?: string;
};

function submission(meta: TemplateInput, version: VersionInput, file: Blob | null, stamp: string): Submission | null {
	const settings = templateInput.safeParse(meta);
	const data = versionInput.safeParse({
		...version,
		documentJson: meta.kind === 'editor' ? version.documentJson : null,
	});
	if (!settings.success || !data.success || (meta.kind === 'pdf_overlay' && !file)) return null;
	return {
		meta: settings.data,
		version: data.data,
		stamp,
		file: meta.kind === 'pdf_overlay' ? (file ?? undefined) : undefined,
		createId: newId(),
		versionId: newId(),
	};
}

/** A retry resumes the first unconfirmed operation with its original input and request ID.
 * Never adopt the revision of someone else's publication as the editor's next starting point. */
export class StudioPublication {
	#origin = $state.raw<Origin | null>(null);
	#retry: Submission | null = null;
	readonly #scope: ReturnType<typeof sessionScope>;
	uncertain = $state(false);

	constructor(
		private readonly source: ScopedSource,
		private readonly repo: TemplateWriter,
		original?: Origin,
	) {
		this.#scope = sessionScope(source);
		if (original)
			this.#origin = { id: original.id, revision: original.revision, currentVersionId: original.currentVersionId };
	}
	get isNew() {
		return !this.#origin;
	}

	async save(meta: TemplateInput, version: VersionInput, file: Blob | null, stamp: string) {
		this.#scope.check();
		const draft = this.#retry ?? submission(meta, version, file, stamp);
		if (!draft) return null;
		try {
			await this.#publish(draft);
			this.#retry = null;
			this.uncertain = false;
			return draft.stamp;
		} catch (error) {
			this.uncertain = this.#scope.active() && receiptUncertain(error);
			this.#retry = this.uncertain ? draft : null;
			throw error;
		}
	}

	#conflict() {
		return new ApiError('conflict', this.source.t('error.conflict'));
	}

	async #publish(draft: Submission) {
		if (!draft.metadataSaved) {
			const previous = this.#origin;
			const current = previous
				? await this.repo.patch(previous.id, { ...draft.meta, revision: previous.revision })
				: await this.repo.create({ ...draft.meta, requestId: draft.createId });
			this.#scope.check();
			if (
				current.currentVersionId !== (previous?.currentVersionId ?? null) ||
				current.archived ||
				JSON.stringify(templateInput.parse(current)) !== JSON.stringify(draft.meta)
			)
				throw this.#conflict();
			this.#origin = { id: current.id, revision: current.revision, currentVersionId: current.currentVersionId };
			draft.metadataSaved = true;
		}

		const origin = this.#origin;
		if (!origin) throw this.#conflict();
		if (!draft.publishedId) {
			const saved = await this.repo.version(
				origin.id,
				{ ...draft.version, requestId: draft.versionId, expectedRevision: origin.revision },
				draft.file,
			);
			this.#scope.check();
			draft.publishedId = saved.id;
		}
		const after = await this.repo.get(origin.id);
		this.#scope.check();
		if (after.currentVersionId !== draft.publishedId || after.revision !== origin.revision + 1 || after.archived)
			throw this.#conflict();
		this.#origin = { id: after.id, revision: after.revision, currentVersionId: after.currentVersionId };
	}
}
