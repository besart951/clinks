import 'dart:convert';

import 'store.dart';

abstract interface class TaskRepository {
  Future<void> addTask(
    String title,
    String? due,
    String? assignee, {
    String? party,
  });
  Future<void> complete(String id, bool done);
}

class LocalTasks implements TaskRepository {
  final WorkspaceStore store;
  LocalTasks(this.store);
  @override
  Future<void> complete(String id, bool done) =>
      store.update('tasks', id, {'status': done ? 'done' : 'todo'});
  @override
  Future<void> addTask(
    String title,
    String? due,
    String? assignee, {
    String? party,
  }) async {
    await store.insert('tasks', {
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
  }
}
