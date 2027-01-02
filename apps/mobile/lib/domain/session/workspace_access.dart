import '../capture/scan_kind.dart';
import 'permissions.g.dart';
import 'tenant.g.dart';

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
    required Set<String> permissions,
    required this.checked,
  }) : permissions = Set.unmodifiable(permissions);

  bool get hasCare => can('spitex.own.read');
  bool get hasCalendar => hasCare || can('calendar.read');
  bool get spitexFocused => tenant.featureFlags.contains('spitex_focused');
  bool get canScan => ScanKind.values.any((kind) => kind.canRead(can));
  // The mobile editor requires contact editing. The synced comments table
  // also requires permission to read the target.
  bool get canComment => can('contacts.write') && can('contacts.read');
  bool get canRecord =>
      can('planner.write') ||
      can('spitex.write') ||
      can('physio.write') ||
      canComment;
  bool valid(DateTime now) =>
      !now.isBefore(checked) &&
      now.isBefore(checked.add(const Duration(hours: 24)));
  bool can(String right) {
    final rule = permissionRules[right];
    if (rule == null) return false;
    if (rule.module case final module?) {
      if (!tenant.enabledModules.contains(module)) return false;
    }
    return admin || rule.grants.any(permissions.contains);
  }
}
