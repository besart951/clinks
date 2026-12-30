import 'package:clinks_mobile/data/tasks/task_list.dart';
import 'package:clinks_mobile/data/tasks/task_repository.dart';
import 'package:clinks_mobile/domain/contacts/directory.dart';
import 'package:clinks_mobile/features/shared/navigation.dart';
import 'package:clinks_mobile/features/tasks/tasks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/workspace.dart';

class _Tasks implements TaskRepository {
  final updates = <(String, bool)>[];
  @override
  Future<void> complete(String id, bool done) async => updates.add((id, done));

  @override
  Future<void> addTask(
    String title,
    String? due,
    String? assignee, {
    String? party,
  }) async => fail('Unexpected create');
}

void main() {
  final grant = accessFor(
    permissions: [
      'spitex.read',
      'planner.read',
      'planner.write',
      'calendar.read',
    ],
  );
  final rows = [
    for (final id in ['closed', 'open', 'regular', 'other'])
      <String, Object?>{
        'id': id,
        'title': id,
        'status': id == 'open' ? 'todo' : 'done',
        'assignee_ids': '["u"]',
        if (id != 'regular') 'report_visit_id': 'visit',
        if (id != 'regular')
          'report_recipient_id': id == 'other' ? 'someone' : 'u',
      },
  ];

  test(
    'private reminders require the current recipient and all read permissions',
    () {
      expect(readTasks(rows, grant).map((e) => e.id), [
        'closed',
        'open',
        'regular',
      ]);
      expect(
        readTasks(
          rows,
          accessFor(permissions: ['planner.read', 'planner.write']),
        ).single.id,
        'regular',
      );
    },
  );

  testWidgets('only completed report reminders have a disabled checkbox', (
    tester,
  ) async {
    final nav = WorkspaceNavigation((k) => k, () {}, () => false);
    final repo = _Tasks();
    final view = TaskView(nav, grant, Directory({}, [], hasRoles: false), repo);
    await tester.pumpWidget(
      MaterialApp(
        navigatorKey: nav.navigator,
        scaffoldMessengerKey: nav.messenger,
        home: Scaffold(
          body: Column(
            children: readTasks(rows, grant).map(view.taskRow).toList(),
          ),
        ),
      ),
    );
    expect(
      tester
          .widget<CheckboxListTile>(
            find.widgetWithText(CheckboxListTile, 'closed'),
          )
          .onChanged,
      isNull,
    );
    expect(find.text('other'), findsNothing);
    await tester.tap(find.text('open'));
    await tester.pump();
    await tester.tap(find.text('regular'));
    await tester.pumpAndSettle();
    expect(repo.updates, [('open', true), ('regular', false)]);
  });
}
