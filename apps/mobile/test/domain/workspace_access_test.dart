import 'package:clinks_mobile/domain/session/workspace_access.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/workspace.dart';

void main() {
  test('dictation cannot queue a comment with a write-only contact grant', () {
    expect(accessFor(permissions: ['contacts.write']).canComment, false);
    expect(accessFor(permissions: ['contacts.read']).canComment, false);
    expect(
      accessFor(permissions: ['contacts.read', 'contacts.write']).canComment,
      true,
    );
  });
  test('the physio module owns appointment booking', () {
    const permission = 'booking.manage';
    expect(
      accessFor(
        modules: const ['physio'],
        permissions: const [permission],
      ).can(permission),
      isTrue,
    );
    expect(
      accessFor(
        modules: const ['planner'],
        permissions: const [permission],
      ).can(permission),
      isFalse,
    );
    expect(
      accessFor(
        modules: const ['physio'],
        permissions: const [],
      ).can(permission),
      isFalse,
    );
  });

  test('account and role management do not depend on an optional module', () {
    const rights = [
      'team.manage',
      'roles.manage',
      'billing.manage',
      'settings.manage',
      'audit.read',
    ];
    final access = accessFor(modules: const [], permissions: rights);
    for (final right in rights) {
      expect(access.can(right), isTrue, reason: right);
    }
  });

  test('an administrator still needs the module and a supported operation', () {
    final grant = accessFor(modules: const ['spitex']);
    final admin = WorkspaceAccess(
      tenant: grant.tenant,
      user: grant.user,
      role: grant.role,
      admin: true,
      permissions: const {},
      checked: grant.checked,
    );
    expect(admin.can('spitex.own.read'), isTrue);
    expect(admin.can('physio.read'), isFalse);
    expect(admin.can('contacts.write'), isTrue);
    expect(admin.can('contacts.unknown'), isFalse);
    expect(admin.can('spitex.unknown'), isFalse);
  });

  test(
    'read access to all visits includes own visits only in this direction',
    () {
      expect(
        accessFor(permissions: const ['spitex.own.read']).can('spitex.read'),
        isFalse,
      );
      expect(
        accessFor(permissions: const ['spitex.read']).can('spitex.own.read'),
        isTrue,
      );
      expect(
        accessFor(permissions: const ['spitex.write']).can('spitex.own.read'),
        isFalse,
      );
      expect(
        accessFor(
          modules: const [],
          permissions: const ['spitex.read'],
        ).can('spitex.own.read'),
        isFalse,
      );
    },
  );
}
