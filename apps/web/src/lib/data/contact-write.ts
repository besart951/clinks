import type { Draft, Patch, VersionedRecord } from '@clinks/contracts/repository';
import type { PartyId } from '@clinks/domain/ids';
import type { OrganizationProfile, Party, PersonProfile } from '@clinks/domain/party';
import type { PartyLink } from '@clinks/domain/party-links';
import type { ReferrerFacet } from '@clinks/domain/party-facets';
import type { PartyAddress } from '@clinks/domain/party-addresses';
import type { PartyContactPoint } from '@clinks/domain/party-contact-points';
import { type PartyRole, type PartyRoleEntry } from '@clinks/domain/party-roles';

export interface PendingWrites<Row extends VersionedRecord, Write, Update = Patch<Row>> {
	prepareCreate(draft: Draft<Row>, id: Row['id']): Write;
	prepareUpdate(id: Row['id'], revision: number, fields: Update): Write;
	prepareRemove(id: Row['id'], revision: number): Write;
}

type Profile<Row extends VersionedRecord, Write> = Pick<PendingWrites<Row, Write>, 'prepareCreate' | 'prepareUpdate'>;
export interface ContactTables<Write> {
	parties: Profile<Party, Write>;
	people: Profile<PersonProfile, Write>;
	organisations: Profile<OrganizationProfile, Write>;
	addresses: PendingWrites<PartyAddress, Write>;
	points: PendingWrites<PartyContactPoint, Write>;
	links: Pick<PendingWrites<PartyLink, Write>, 'prepareCreate'>;
	referrers: Pick<PendingWrites<ReferrerFacet, Write>, 'prepareCreate'>;
	roles: Pick<PendingWrites<PartyRoleEntry, Write>, 'prepareCreate' | 'prepareRemove'>;
}

/** One form is one commit. The plan chooses rows, each backend supplies its own prepared statements. */
export interface ContactWrite {
	id: PartyId;
	changedRoles: readonly PartyRole[];
	prepare<Write>(tables: ContactTables<Write>): Write[];
}
export type SaveContact = (write: ContactWrite) => Promise<Party>;
