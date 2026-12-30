import type { MediaScope } from '@clinks/domain/media';
import type { TenantId } from '@clinks/domain/ids';
import type { OfferView } from '@clinks/contracts/media-offers';
import type {
	EditorialDetails,
	EditorialIndex,
	EditorialPublished,
	EditorialRecord,
} from '@clinks/contracts/media-editorial';
import type { LibrarySettings, StorageInventory } from '@clinks/contracts/media-settings';

interface Library {
	id: string;
	tenantId: TenantId;
	scope: MediaScope;
}

export interface MockMediaOffers extends Library {
	versions: OfferView[];
}

export interface MockMediaEditorial extends Library {
	records: EditorialRecord[];
	published: (Omit<EditorialPublished, 'draft'> & { draft: EditorialDetails })[];
	sources: EditorialIndex['sources'];
}

export interface MockMediaSettings extends Library {
	settings: LibrarySettings;
	storage?: StorageInventory;
}
