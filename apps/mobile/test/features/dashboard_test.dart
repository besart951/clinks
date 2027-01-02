import 'package:clinks_mobile/domain/agenda/agenda.dart';
import 'package:clinks_mobile/domain/time/work_time.dart';
import 'package:clinks_mobile/features/dashboard/dashboard_model.dart';
import 'package:clinks_mobile/features/shared/workspace_tab.dart';
import 'package:flutter_test/flutter_test.dart';

import '../support/workspace.dart';

void main() {
  test(
    'dashboard reflects local day rollover, unread notices and my open tasks',
    () {
      final clock = DateTime(2026, 1, 15, 0, 7);
      final dashboard = DashboardModel(
        grant: accessFor(),
        agenda: Agenda([], care: true),
        now: clock,
        time: TimeSheet(
          blocks: [
            (
              date: '2026-01-14',
              kind: 'work',
              start: clock.subtract(const Duration(minutes: 15)),
              end: null,
              startLocation: null,
              endLocation: null,
            ),
          ],
          targets: [(from: '2026-01-01', weekly: 2400)],
          daysOff: [],
          submitted: [],
          accounts: {},
        ),
        tasks: [
          for (final (id, mine, done) in [
            ('1', false, false),
            ('2', true, true),
            ('3', true, false),
          ])
            (
              id: id,
              mine: mine,
              report: false,
              done: done,
              title: 'Test',
              due: null,
            ),
        ],
        notices: [
          (id: '1', read: true, message: null),
          (id: '2', read: false, message: null),
        ],
      );
      expect(dashboard.hours, (worked: 7, target: 480));
      expect(dashboard.calendar, WorkspaceTab.visits);
      expect(dashboard.pending.single.id, '3');
      expect(dashboard.unread.single.id, '2');
      expect(dashboard.pending.clear, throwsUnsupportedError);
    },
  );
}
