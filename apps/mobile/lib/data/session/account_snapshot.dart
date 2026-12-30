import '../../domain/session/tenant.g.dart';
import '../../domain/session/workspace_access.dart';
import '../rows.dart';

/// Keep the signed-in directory and the one grant confirmed by /me.
/// A different membership in the same response cannot activate another tenant.
final class AccountSnapshot {
  final String userId;
  final List<TenantSummary> tenants;
  final WorkspaceAccess? active;
  const AccountSnapshot._(this.userId, this.tenants, this.active);

  factory AccountSnapshot.fromJson(RowData data, DateTime checked) {
    final userId = (data['user'] as RowData).id;
    final tenants = List<TenantSummary>.unmodifiable(
      (data['tenants'] as List).cast<RowData>().map(TenantSummary.fromJson),
    );
    final selected = tenants
        .where((item) => item.id == data['tenantId'])
        .firstOrNull;
    final access = selected == null
        ? null
        : _grant(data, userId, selected, checked);
    return AccountSnapshot._(userId, tenants, access);
  }

  static WorkspaceAccess? _grant(
    RowData data,
    String userId,
    TenantSummary tenant,
    DateTime checked,
  ) {
    final member = (data['memberships'] as List)
        .cast<RowData>()
        .where(
          (item) =>
              item['userId'] == userId &&
              item['tenantId'] == tenant.id &&
              item['status'] == 'active',
        )
        .firstOrNull;
    if (member == null) return null;
    final role = (data['roles'] as List)
        .cast<RowData>()
        .where(
          (item) =>
              item['tenantId'] == tenant.id && item['id'] == member['roleId'],
        )
        .firstOrNull;
    if (role == null) return null;
    return WorkspaceAccess(
      tenant: tenant,
      user: userId,
      role: role.id,
      membership: member.optionalText('id'),
      admin: role['kind'] == 'administrator',
      permissions: Set<String>.from(role['permissions'] as List),
      checked: checked.toUtc(),
    );
  }
}
