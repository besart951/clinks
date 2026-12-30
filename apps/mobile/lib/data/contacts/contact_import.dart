import '../../domain/capture/contact_card.dart';
import '../local/records.dart';

Future<void> importContact(RowWriter rows, ContactCard card) async {
  final id = await rows.insert('parties', {
    'kind': 'person',
    'display_name': card.name,
    'notes': '',
    'labels': '[]',
    'newsletter': 'none',
    'reminders': 1,
    'archived': 0,
  });
  final names = card.name.split(' ');
  await rows.insert('party_people', {
    'party_id': id,
    'first_name': names.take(names.length - 1).join(' '),
    'last_name': names.last,
    'salutation': '',
    'title': '',
    'gender': '',
  }, id: id);
  for (final (channel, value) in [
    ('phone', card.phone),
    ('email', card.email),
  ]) {
    if (value.isEmpty) continue;
    await rows.insert('party_contact_points', {
      'party_id': id,
      'channel': channel,
      'context': 'private',
      'value': value,
      'label': '',
      'is_primary': 1,
    });
  }
}
