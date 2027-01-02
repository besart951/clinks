import '../../domain/agenda/agenda.dart';
import '../../domain/notifications/notice.dart';
import '../../domain/session/workspace_access.dart';
import '../../domain/tasks/task_item.dart';
import '../../domain/time/work_time.dart';

import '../shared/workspace_tab.dart';

/// All cards reflect the same instant, even when a shift spans midnight.
class DashboardModel {
  final DaySummary summary;
  final WorkspaceTab? calendar;
  final ({int worked, int target})? hours;
  final List<TaskItem> pending;
  final List<Notice> unread;
  final bool focused, canScan, canRecord, canReadTasks;

  DashboardModel({
    required WorkspaceAccess grant,
    required DateTime now,
    required Agenda agenda,
    required TimeSheet time,
    required List<TaskItem> tasks,
    required List<Notice> notices,
  }) : summary = agenda.summary(now),
       calendar = WorkspaceTab.calendarFor(grant),
       hours = WorkspaceTab.time.available(grant)
           ? (worked: time.minutes(now, now: now), target: time.target(now))
           : null,
       pending = List.unmodifiable(
         tasks.where((task) => task.mine && !task.done),
       ),
       unread = List.unmodifiable(notices.where((notice) => !notice.read)),
       focused = grant.spitexFocused,
       canScan = grant.canScan,
       canRecord = grant.canRecord,
       canReadTasks = WorkspaceTab.tasks.available(grant);
}
