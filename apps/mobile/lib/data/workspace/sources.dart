import '../agenda/visits.dart';
import '../contacts/directory.dart';
import '../notifications/notices.dart';
import '../sync/pending_actions.dart';
import '../tasks/task_list.dart';
import '../time/time_sheet.dart';

/// Subscribe to the same inputs that determine when a projection is stale.
abstract final class WorkspaceTables {
  static const all = [
    ...directorySources,
    ...timeSources,
    visitSource,
    taskSource,
    noticeSource,
    pendingSource,
  ];
}
