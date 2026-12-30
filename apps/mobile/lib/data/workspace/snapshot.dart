import '../../domain/agenda/agenda.dart';
import '../../domain/contacts/directory.dart';
import '../../domain/notifications/notice.dart';
import '../../domain/session/workspace_access.dart';
import '../../domain/sync/pending_action.dart';
import '../../domain/tasks/task_item.dart';
import '../../domain/time/work_time.dart';
import '../agenda/visits.dart';
import '../contacts/directory.dart';
import '../local/record_source.dart';
import '../notifications/notices.dart';
import '../rows.dart';
import '../sync/pending_actions.dart';
import '../tasks/task_list.dart';
import '../time/time_sheet.dart';

/// Decode each projection only when its input stream changes. An unrelated
/// update, such as a notification, must not rebuild the entire address book.
class WorkspaceSnapshot {
  final Map<String, Rows> _rows;
  final WorkspaceAccess grant;
  final Directory directory;
  final Agenda agenda;
  final TimeSheet time;
  final List<TaskItem> tasks;
  final List<Notice> notices;
  final List<PendingAction> pending;

  WorkspaceSnapshot._(
    this._rows,
    this.grant,
    this.directory,
    this.agenda,
    this.time,
    this.tasks,
    this.notices,
    this.pending,
  );

  factory WorkspaceSnapshot(
    WorkspaceAccess grant,
    Map<String, Rows> rows, {
    WorkspaceSnapshot? previous,
  }) {
    bool same(Iterable<RecordSource> keys) =>
        previous != null &&
        identical(previous.grant, grant) &&
        keys.every(
          (key) => identical(previous._rows[key.name], rows[key.name]),
        );

    T project<T>(RecordSource source, T? last, T Function(Rows) decode) =>
        last != null && same([source])
        ? last
        : decode(rows[source.name] ?? const <RowData>[]);

    return WorkspaceSnapshot._(
      Map.unmodifiable(rows),
      grant,
      same(directorySources)
          ? previous!.directory
          : readDirectory(rows, grant.user),
      project(
        visitSource,
        previous?.agenda,
        (rows) => readAgenda(rows, care: grant.hasCare),
      ),
      same(timeSources) ? previous!.time : readTimeSheet(rows),
      project(taskSource, previous?.tasks, (rows) => readTasks(rows, grant)),
      project(noticeSource, previous?.notices, readNotices),
      project(pendingSource, previous?.pending, readPending),
    );
  }
}

Stream<WorkspaceSnapshot> projectWorkspace(
  WorkspaceAccess grant,
  Stream<Map<String, Rows>> rows,
) {
  WorkspaceSnapshot? previous;
  return rows.map(
    (entry) => previous = WorkspaceSnapshot(grant, entry, previous: previous),
  );
}
