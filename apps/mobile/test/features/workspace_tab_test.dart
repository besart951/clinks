import 'package:clinks_mobile/features/shared/workspace_tab.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/workspace.dart';

void main() {
  test('primary destinations and shortcuts agree for every combination of read permissions', () {
    const permissions = [
      'contacts.read',
      'calendar.read',
      'time.track',
      'spitex.own.read',
      'planner.read',
    ];
    for (var mask = 0; mask < 1 << permissions.length; mask++) {
      final rights = [
        for (final (i, key) in permissions.indexed)
          if (mask & (1 << i) != 0) key,
      ];
      final grant = accessFor(permissions: rights);
      final tabs = WorkspaceTab.primary(grant);
      final care = rights.contains('spitex.own.read');
      final calendar = care
          ? WorkspaceTab.visits
          : rights.contains('calendar.read')
          ? WorkspaceTab.appointments
          : null;
      expect(WorkspaceTab.calendarFor(grant), calendar);
      expect(tabs, [
        WorkspaceTab.start,
        ?calendar,
        if (rights.contains('time.track')) WorkspaceTab.time,
        if (care || rights.contains('contacts.read')) WorkspaceTab.contacts,
        WorkspaceTab.more,
      ], reason: rights.join(', '));
      for (final tab in WorkspaceTab.values) {
        expect(
          tab.available(grant),
          tabs.contains(tab) ||
              tab == WorkspaceTab.messages ||
              tab == WorkspaceTab.sync ||
              (tab == WorkspaceTab.tasks && rights.contains('planner.read')),
          reason: '${tab.name} for $rights',
        );
      }
    }
  });
}
