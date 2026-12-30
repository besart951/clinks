import 'package:material_ui/material_ui.dart';

import '../../data/tasks/task_repository.dart';
import '../../domain/contacts/directory.dart';
import '../../domain/session/workspace_access.dart';
import '../../domain/shared/dates.dart';
import '../../domain/tasks/task_item.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import '../shared/submit_button.dart';

class TaskView {
  final WorkspaceNavigation nav;
  final WorkspaceAccess grant;
  final Directory directory;
  final TaskRepository repo;
  TaskView(this.nav, this.grant, this.directory, this.repo);
  Label get t => nav.t;

  Widget taskRow(TaskItem r) => CheckboxListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(r.title),
    subtitle: r.due == null ? null : Text(r.due!),
    value: r.done,
    onChanged: !r.canToggle || !grant.can('planner.write')
        ? null
        : (v) => nav.run(() => repo.complete(r.id, v == true)),
  );
  List<Widget> tasks(List<TaskItem> items) => [
    if (grant.can('planner.write')) ...[
      FilledButton.icon(
        onPressed: () => newTask(),
        label: Text(t('task')),
        icon: const Icon(Icons.add),
      ),
      const SizedBox(height: 14),
    ],
    for (final done in [false, true])
      panel([
        title(t(done ? 'done' : 'pending')),
        for (final row in items.where((r) => r.done == done)) taskRow(row),
      ]),
  ];
  Future<void> newTask({String text = '', String? party}) async {
    String value = text;
    String? due;
    String assignee = grant.user;
    await nav.sheet<void>(
      (ctx) => StatefulBuilder(
        builder: (ctx, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            title(t('task')),
            MobileTitleField(
              initialValue: value,
              autofocus: true,
              maxLength: 200,
              onChanged: (v) => update(() => value = v),
              label: t('title'),
            ),
            DropdownButtonFormField<String>(
              initialValue: assignee,
              decoration: InputDecoration(labelText: t('assign')),
              isExpanded: true,
              items: [
                DropdownMenuItem(value: grant.user, child: Text(t('me'))),
                for (final u in directory.colleagues)
                  DropdownMenuItem(value: u.id, child: Text(u.name)),
              ],
              onChanged: (v) => assignee = v!,
            ),
            item(Icons.event, t('due'), () async {
              final d = await showDatePicker(
                context: ctx,
                firstDate: DateTime(2000),
                lastDate: DateTime(2100),
              );
              if (d != null && ctx.mounted) update(() => due = dayKey(d));
            }, detail: due),
            SubmitButton(
              onPressed: value.trim().isEmpty || value.length > 200
                  ? null
                  : () async {
                      if (await nav.run(
                            () => repo.addTask(
                              value,
                              due,
                              assignee,
                              party: party,
                            ),
                          ) &&
                          ctx.mounted) {
                        Navigator.pop(ctx);
                      }
                    },
              child: Text(t('save')),
            ),
          ],
        ),
      ),
    );
  }
}
