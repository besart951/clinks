import 'dart:convert';

import '../../domain/session/tenant.g.dart';
import '../../domain/session/workspace_access.dart';
import '../rows.dart';
import '../secrets/secret_slot.dart';
import 'cache_key.dart';

abstract interface class WorkspaceLease {
  Future<WorkspaceAccess?> read({String? scopeKey});
  Future<void> renew(WorkspaceAccess grant, {required String? scopeKey});
  Future<void> clear();
}

final class StoredWorkspaceLease implements WorkspaceLease {
  final SecretSlot _slot;
  StoredWorkspaceLease(this._slot);

  @override
  Future<WorkspaceAccess?> read({String? scopeKey}) async {
    final stored = _storedLease(await _slot.read());
    // A legacy record is usable offline, but cannot confirm the identity of a known new session.
    if (scopeKey != null && scopeKey != stored?.scopeKey) return null;
    return stored?.grant;
  }

  /// The opaque server key is used for token rotation, never for the local database path.
  Future<String?> savedScopeKey() async =>
      _storedLease(await _slot.read())?.scopeKey;

  /// A directory refresh can confirm a changed role before a workspace is opened.
  /// Only an explicit open or in-workspace verification may extend offline access.
  Future<void> retainMatching(
    WorkspaceAccess? active,
    String api, {
    required bool Function() current,
  }) async {
    final allowed = active?.scope(api);
    await _slot.replaceIf((saved) {
      if (!current() || saved == null) return false;
      return allowed == null ||
          _storedLease(saved)?.grant.scope(api) != allowed;
    }, null);
  }

  @override
  Future<void> renew(WorkspaceAccess grant, {required String? scopeKey}) =>
      _slot.write(encodeLease(grant, scopeKey: scopeKey));

  @override
  Future<void> clear() => _slot.write(null);
}

/// Stable wire format for existing workspace.v1 entries in the device's secure storage.
String encodeLease(WorkspaceAccess grant, {String? scopeKey}) => jsonEncode({
  'scopeKey': ?scopeKey,
  'tenant': {
    'id': grant.tenant.id,
    'name': grant.tenant.name,
    'industry': grant.tenant.industry,
    'enabledModules': grant.tenant.enabledModules,
    if (grant.tenant.featureFlags.isNotEmpty)
      'featureFlags': grant.tenant.featureFlags,
  },
  'user': grant.user,
  'role': grant.role,
  'membership': grant.membership,
  'admin': grant.admin,
  'permissions': grant.permissions.toList(),
  'checked': grant.checked.toIso8601String(),
});

({WorkspaceAccess grant, String? scopeKey})? _storedLease(String? saved) {
  if (saved == null) return null;
  // A damaged backup cannot authorize an offline open or prevent a fresh server login.
  try {
    final data = jsonDecode(saved) as RowData;
    return (grant: _grant(data), scopeKey: data.optionalText('scopeKey'));
  } on FormatException {
    return null;
  } on TypeError {
    return null;
  }
}

WorkspaceAccess decodeLease(String saved) =>
    _grant(jsonDecode(saved) as RowData);

WorkspaceAccess _grant(RowData data) {
  return WorkspaceAccess(
    tenant: TenantSummary.fromJson(data['tenant'] as RowData),
    user: data.text('user'),
    role: data.text('role'),
    membership: data.optionalText('membership'),
    admin: data['admin'] as bool,
    permissions: Set<String>.from(data['permissions'] as List),
    checked: DateTime.parse(data.text('checked')),
  );
}
