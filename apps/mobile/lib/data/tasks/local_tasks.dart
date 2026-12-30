import 'dart:convert';

import '../../domain/shared/record_unavailable.dart';
import '../../domain/tasks/task_item.dart';
import '../contacts/current_party.dart';
import '../local/records.dart';
import 'task_list.dart';
import 'task_repository.dart';

class LocalTasks implements TaskRepository {
  final Transactions _transactions;
  LocalTasks(this._transactions);

  @override
  Future<void> complete(String id, bool done) =>
      _transactions.write((rows) async {
        final current = await rows.first('tasks', 'id=?', [id]);
        if (current == null || !rows.grant.can('planner.write')) return;
        final item = readTask(current, rows.grant);
        if (item == null || !item.canToggle || item.done == done) return;
        await rows.update('tasks', id, {'status': done ? 'done' : 'todo'});
      });

  @override
  Future<void> addTask(
    String title,
    String? due,
    String? assignee, {
    String? party,
  }) => _transactions.write((rows) async {
    if (!rows.grant.can('planner.write')) throw RecordUnavailable();
    if (party != null) await requireActiveParty(rows, party);
    await rows.insert('tasks', {
      'title': title.trim(),
      'description': '',
      'status': 'todo',
      'priority': 'medium',
      'assignee_ids': jsonEncode([?assignee]),
      'due_date': due,
      'labels': '[]',
      'sort_order': 0,
      'party_id': party,
      'checklist': '[]',
    });
  });
}
