import 'dart:convert';

import '../../domain/session/workspace_access.dart';
import '../../domain/tasks/task_item.dart';
import '../local/record_source.dart';
import '../rows.dart';

const taskSource = RecordSource(
  'tasks',
  [
    'id',
    'title',
    'due_date',
    'status',
    'assignee_ids',
    'report_visit_id',
    'report_recipient_id',
  ],
  order: [ColumnOrder('due_date', nullsLast: true), ColumnOrder('title')],
);

TaskItem? readTask(RowData row, WorkspaceAccess grant) {
  final report = row['report_visit_id'] != null;
  if (report &&
      (row['report_recipient_id'] != grant.user ||
          !grant.can('planner.read') ||
          !grant.can('calendar.read') ||
          !grant.can('spitex.read'))) {
    return null;
  }
  final assigned =
      jsonDecode(row.optionalText('assignee_ids') ?? '[]') as List<Object?>;
  return (
    id: row.id,
    title: row.text('title'),
    due: row.optionalText('due_date'),
    done: row['status'] == 'done',
    mine: assigned.contains(grant.user),
    report: report,
  );
}

List<TaskItem> readTasks(Rows rows, WorkspaceAccess grant) =>
    List.unmodifiable([for (final row in rows) ?readTask(row, grant)]);
