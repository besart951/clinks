import 'package:material_ui/material_ui.dart';

import '../../domain/agenda/agenda.dart';
import '../../domain/notifications/notice.dart';
import '../../domain/tasks/task_item.dart';
import '../shared/date_labels.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import '../shared/workspace_tab.dart';
import 'dashboard_model.dart';

class Dashboard {
  final WorkspaceNavigation nav;
  final DashboardModel vm;
  final ValueChanged<WorkspaceTab> go;
  final VoidCallback unassigned, showChat, scan, voice, security;
  final Widget Function() clockPanel;
  final Widget Function(Visit) visit;
  final Widget Function(Notice) notice;
  final Widget Function(TaskItem) taskRow;
  final bool pendingLogin;
  Dashboard({
    required this.nav,
    required this.vm,
    required this.go,
    required this.unassigned,
    required this.showChat,
    required this.scan,
    required this.voice,
    required this.security,
    required this.clockPanel,
    required this.visit,
    required this.notice,
    required this.taskRow,
    required this.pendingLogin,
  });
  Label get t => nav.t;

  List<Widget> dashboard() {
    final summary = vm.summary, next = summary.next;
    final pending = vm.pending, notices = vm.unread;
    final calendar = vm.calendar, hours = vm.hours;
    final cards = <Widget>[
      if (calendar != null)
        stat(
          '${summary.done}/${summary.total}',
          t(calendar.name),
          () => go(calendar),
        ),
      if (hours != null)
        stat(
          '${durationText(hours.worked)} / ${durationText(hours.target)}',
          t('hours'),
          () => go(WorkspaceTab.time),
        ),
      if (calendar != null && !vm.focused)
        stat('${summary.unassigned}', t('unassigned'), () {
          unassigned();
          go(calendar);
        }),
    ];
    final shortcuts = [
      shortcut(Icons.forum_outlined, 'chat', () => showChat()),
      if (vm.canScan) shortcut(Icons.qr_code_scanner, 'scanner', scan),
      if (vm.canRecord)
        shortcut(Icons.mic_none_rounded, 'voice', () => voice()),
      if (vm.canReadTasks)
        shortcut(
          Icons.task_alt,
          'tasks',
          () => go(WorkspaceTab.tasks),
          count: pending.length,
        ),
    ];
    return [
      if (hours != null) clockPanel(),
      if (calendar != null)
        if (next != null) visit(next) else panel([Text(t('none'))]),
      if (cards.isNotEmpty)
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 7,
            children: cards,
          ),
        ),
      if (!vm.focused)
        panel([
          LayoutBuilder(
            builder: (context, constraints) {
              final minimum = MediaQuery.textScalerOf(context).scale(12) * 6.5;
              final columns = (constraints.maxWidth / minimum).floor().clamp(
                1,
                shortcuts.length,
              );
              final perRow = columns == 3 && shortcuts.length == 4 ? 2 : columns;
              return Wrap(
                alignment: WrapAlignment.center,
                runSpacing: 16,
                children: [
                  for (final action in shortcuts)
                    SizedBox(width: constraints.maxWidth / perRow, child: action),
                ],
              );
            },
          ),
        ]),
      if (!vm.focused) ...[
        title(t('action')),
        panel([
          if (pendingLogin) item(Icons.shield_outlined, t('login'), security),
          if (!pendingLogin && notices.isEmpty && pending.isEmpty)
            Text(t('nothing')),
          for (final n in notices.take(3)) notice(n),
          for (final task in pending.take(3)) taskRow(task),
        ]),
      ],
    ];
  }

  Widget stat(String value, String label, VoidCallback tap) => Expanded(
    child: InkWell(
      onTap: tap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 14),
        margin: const EdgeInsets.only(bottom: 12),
        decoration: BoxDecoration(
          color: nav.palette.surface,
          border: Border.all(color: nav.palette.outlineVariant),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value,
                maxLines: 1,
                style: const TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            Text(
              label,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12),
            ),
          ],
        ),
      ),
    ),
  );
  Widget shortcut(
    IconData icon,
    String label,
    VoidCallback tap, {
    int count = 0,
  }) => InkWell(
    onTap: tap,
    child: Column(
      children: [
        Badge.count(
          count: count,
          isLabelVisible: count > 0,
          child: CircleAvatar(
            backgroundColor: nav.palette.primary.withValues(alpha: .10),
            child: Icon(icon, color: nav.palette.primary),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          t(label),
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ],
    ),
  );
}
