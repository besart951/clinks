import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/session/account_snapshot.dart';
import 'package:clinks_mobile/data/workspace/lease.dart';
import 'package:flutter_test/flutter_test.dart';

const tenant = {
  'id': 'a',
  'name': 'Practice',
  'industry': 'spitex',
  'enabledModules': ['planner'],
};
const member = {
  'id': 'm',
  'userId': 'u',
  'tenantId': 'a',
  'roleId': 'r',
  'status': 'active',
};
const role = {
  'id': 'r',
  'tenantId': 'a',
  'kind': 'custom',
  'permissions': ['planner.read'],
};
final checked = DateTime.utc(2027, 1, 2, 12);
AccountSnapshot snapshot({
  String selected = 'a',
  RowData membership = member,
  RowData rights = role,
}) => AccountSnapshot.fromJson({
  'tenantId': selected,
  'user': {'id': 'u'},
  'tenants': [
    tenant,
    {...tenant, 'id': 'b'},
  ],
  'memberships': [membership],
  'roles': [rights],
}, checked);

void main() {
  test('only the selected active membership and its role can grant access', () {
    expect(snapshot(selected: 'b').active, isNull);
    expect(
      snapshot(membership: {...member, 'status': 'inactive'}).active,
      isNull,
    );
    expect(snapshot(membership: {...member, 'userId': 'other'}).active, isNull);
    expect(snapshot(rights: {...role, 'tenantId': 'b'}).active, isNull);
    expect(snapshot(rights: {...role, 'id': 'other'}).active, isNull);
    final session = snapshot();
    expect(session.tenants, hasLength(2));
    expect(session.active!.tenant, same(session.tenants.first));
    expect(session.active!.can('planner.read'), true);
    expect(session.active!.can('spitex.read'), false);
  });
  test(
    'the directory and grant cannot be mutated through the transport payload',
    () {
      final permissions = ['planner.read'];
      final account = snapshot(rights: {...role, 'permissions': permissions});
      permissions.add('planner.write');
      expect(account.active!.can('planner.write'), false);
      expect(account.tenants.clear, throwsUnsupportedError);
      expect(account.active!.permissions.clear, throwsUnsupportedError);
    },
  );
  test('workspace.v1 retains tenant, permissions and original expiry across a restart', () {
    const saved =
        '{"tenant":{"id":"a","name":"Practice","industry":"spitex","enabledModules":["planner"]},"user":"u","role":"r","membership":"m","admin":false,"permissions":["planner.read"],"checked":"2027-01-02T12:00:00.000Z"}';
    final grant = decodeLease(saved);
    expect(encodeLease(snapshot().active!), saved);
    expect(encodeLease(grant), saved);
    expect(grant.valid(checked.subtract(const Duration(seconds: 1))), false);
    expect(grant.valid(checked.add(const Duration(hours: 23))), true);
    expect(grant.valid(checked.add(const Duration(hours: 24))), false);
  });
}
