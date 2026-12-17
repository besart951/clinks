import 'dart:convert';

import 'package:crypto/crypto.dart';

import 'models.g.dart';

typedef RowData = Map<String, dynamic>;

class WorkspaceAccess {
  final TenantSummary tenant;
  final String user;
  final String role;
  final String? membership;
  final bool admin;
  final Set<String> permissions;
  final DateTime checked;
  WorkspaceAccess({
    required this.tenant,
    required this.user,
    required this.role,
    this.membership,
    required this.admin,
    required this.permissions,
    required this.checked,
  });

  static WorkspaceAccess? fromAccount(
    RowData account,
    String tenantId,
    DateTime now,
  ) {
    final id = account['user']['id'];
    final member = (account['memberships'] as List)
        .where(
          (m) =>
              m['userId'] == id &&
              m['tenantId'] == tenantId &&
              m['status'] == 'active',
        )
        .firstOrNull;
    final tenant = (account['tenants'] as List)
        .where((m) => m['id'] == tenantId)
        .firstOrNull;
    if (member == null || tenant == null) return null;
    final role = (account['roles'] as List)
        .where((r) => r['tenantId'] == tenantId && r['id'] == member['roleId'])
        .firstOrNull;
    if (role == null) return null;
    return WorkspaceAccess(
      tenant: TenantSummary.fromJson(tenant),
      user: id,
      role: role['id'],
      membership: member['id'],
      admin: role['kind'] == 'administrator',
      permissions: Set<String>.from(role['permissions']),
      checked: now.toUtc(),
    );
  }

  bool valid(DateTime now) =>
      !now.isBefore(checked) &&
      now.isBefore(checked.add(const Duration(hours: 24)));
  bool can(String right) {
    final module = right.split('.').first;
    if (!const {
          'contacts',
          'calendar',
          'documents',
          'time',
          'team',
        }.contains(module) &&
        !tenant.enabledModules.contains(module)) {
      return false;
    }
    return admin ||
        permissions.contains(right) ||
        (right == 'spitex.own.read' && permissions.contains('spitex.read'));
  }

  RowData toJson() => {
    'tenant': {
      'id': tenant.id,
      'name': tenant.name,
      'industry': tenant.industry,
      'enabledModules': tenant.enabledModules,
    },
    'user': user,
    'role': role,
    'membership': membership,
    'admin': admin,
    'permissions': permissions.toList(),
    'checked': checked.toIso8601String(),
  };
  factory WorkspaceAccess.restore(RowData data) => WorkspaceAccess(
    tenant: TenantSummary.fromJson(data['tenant']),
    user: data['user'],
    role: data['role'],
    membership: data['membership'],
    admin: data['admin'],
    permissions: Set<String>.from(data['permissions']),
    checked: DateTime.parse(data['checked']),
  );
  // Never open an earlier, more privileged cache after a role or membership change.
  String scope(String api) => sha256
      .convert(
        utf8.encode(
          jsonEncode([
            api,
            user,
            tenant.id,
            membership,
            role,
            admin,
            permissions.toList()..sort(),
            [...tenant.enabledModules]..sort(),
          ]),
        ),
      )
      .toString();
}
