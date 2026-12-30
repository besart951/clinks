/** Projections used by the directory and activity feed. The upload endpoint only accepts syncedTables. */
export const readOnlyColumns = {
	sync_access: ['tenant_id', 'read_permissions'],
	audit: ['tenant_id', 'actor_id', 'action', 'target', 'created_at'],
	users: ['first_name', 'last_name', 'email', 'avatar_color'],
	memberships: ['tenant_id', 'user_id', 'job_title'],
	/** Minimal client data staff receive for released visits: the `care` and `private` address and phone numbers only. */
	visit_parties: ['tenant_id', 'kind', 'display_name'],
	visit_party_addresses: [
		'tenant_id',
		'party_id',
		'context',
		'street',
		'house_number',
		'zip',
		'city',
		'country',
		'extra',
		'is_primary',
	],
	visit_party_contact_points: ['tenant_id', 'party_id', 'channel', 'context', 'value', 'is_primary'],
	/** Emergency contact and GP links of those clients (`partyCareKinds`), plus their display names and phones. */
	visit_links: ['tenant_id', 'party_id', 'linked_party_id', 'kind'],
	visit_link_parties: ['tenant_id', 'kind', 'display_name'],
	visit_link_contact_points: ['tenant_id', 'party_id', 'channel', 'context', 'value', 'is_primary'],
} as const;
