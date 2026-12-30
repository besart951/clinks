import '../../domain/contacts/directory.dart';
import '../local/record_source.dart';
import '../rows.dart';

const _phoneColumns = ['party_id', 'channel', 'value'];
const _addressColumns = ['party_id', 'street', 'house_number', 'zip', 'city'];
const directorySources = [
  RecordSource('parties', ['id', 'display_name', 'archived']),
  RecordSource('party_roles', ['party_id', 'role']),
  RecordSource('party_addresses', _addressColumns),
  RecordSource('party_contact_points', _phoneColumns),
  RecordSource('visit_parties', ['id', 'display_name']),
  RecordSource('visit_party_addresses', _addressColumns),
  RecordSource('visit_party_contact_points', _phoneColumns),
  RecordSource('users', ['id', 'first_name', 'last_name']),
];

String partyDisplayName(Map<String, Object?> row) =>
    (row['display_name'] as String? ?? '');

Directory readDirectory(Map<String, Rows> data, String user) {
  final roles = <String, Set<String>>{};
  for (final row in data['party_roles'] ?? const <RowData>[]) {
    (roles[row.text('party_id')] ??= <String>{}).add(row.text('role'));
  }
  final phones = <String, String>{}, addresses = <String, String>{};
  for (final key in ['visit_party_contact_points', 'party_contact_points']) {
    for (final row in data[key] ?? const <RowData>[]) {
      if (const {'phone', 'mobile'}.contains(row['channel'])) {
        phones[row.text('party_id')] ??= row.text('value');
      }
    }
  }
  for (final key in ['visit_party_addresses', 'party_addresses']) {
    for (final row in data[key] ?? const <RowData>[]) {
      addresses[row.text('party_id')] ??= [
        row['street'],
        row['house_number'],
        row['zip'],
        row['city'],
      ].nonNulls.join(' ');
    }
  }
  final people = <String, Person>{};
  for (final key in ['visit_parties', 'parties']) {
    for (final row in data[key] ?? const <RowData>[]) {
      final id = row.id;
      people[id] = (
        id: id,
        name: partyDisplayName(row),
        phone: phones[id] ?? '',
        address: addresses[id] ?? '',
        roles: Set<String>.unmodifiable(roles[id] ?? const <String>{}),
        visitOnly: key == 'visit_parties' || people[id]?.visitOnly == true,
        archived: row['archived'] == 1,
      );
    }
  }
  return Directory(people, [
    for (final row in data['users'] ?? const <RowData>[])
      if (row.id != user)
        (
          id: row.id,
          name: [row['first_name'], row['last_name']].nonNulls.join(' '),
        ),
  ], hasRoles: roles.isNotEmpty);
}
