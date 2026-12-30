import 'package:powersync/powersync.dart';

import '../../domain/agenda/agenda.dart';
import '../../domain/session/workspace_access.dart';
import '../agenda/visit_actions.dart';
import '../agenda/workspace_visits.dart';
import '../capture/capture_repository.dart';
import '../care/care_repository.dart';
import '../care/local_care.dart';
import '../chat/chat_repository.dart';
import '../chat/remote_chat.dart';
import '../contacts/comments.dart';
import '../local/combine_rows.dart';
import '../local/store.dart';
import '../notifications/receipts.dart';
import '../rows.dart';
import '../sync/local_outbox.dart';
import '../sync/outbox.dart';
import '../sync/sqlite_queue.dart';
import '../tasks/local_tasks.dart';
import '../tasks/task_repository.dart';
import '../time/local_time.dart';
import '../time/time_repository.dart';
import 'active.dart';
import 'ports.dart';
import 'snapshot.dart';
import 'sources.dart';

class WorkspaceRepository implements WorkspaceServices {
  final ActiveWorkspace _backend;
  final PowerSyncDatabase db;
  @override
  bool get connected => db.currentStatus.connected;
  @override
  bool get hasSynced => db.currentStatus.hasSynced == true;
  @override
  Stream<SyncStatus> get statusStream => db.statusStream;
  @override
  Future<int> pendingWrites() async => (await db.getUploadQueueStats()).count;
  @override
  final WorkspaceAccess grant;
  WorkspaceRepository(this._backend)
    : db = _backend.database,
      grant = _backend.access;
  @override
  void guard() {
    if (!_backend.accessValid) {
      throw StateError('expired');
    }
  }

  late final store = WorkspaceStore(_backend.writes, db, grant, guard);
  @override
  late final capture = CaptureRepository(store);
  @override
  late final TaskRepository tasks = LocalTasks(store);
  @override
  late final TimeRepository time = LocalTime(store);
  @override
  late final CareRepository care = LocalCare(store, store);
  @override
  late final ChatRepository chat = RemoteChat(_backend.authorized, guard);
  @override
  late final Outbox outbox = LocalOutbox(
    SqliteQueue(_backend.writes, db, guard),
    (path, {body}) {
      guard();
      return _backend.authorized(path, body: body);
    },
    () => _backend.offline,
  );
  @override
  Stream<WorkspaceSnapshot> snapshots() => projectWorkspace(grant, watch());

  Stream<Map<String, Rows>> watch() => combineRows({
    for (final source in WorkspaceTables.all)
      source.name: store.observe(source),
  });

  @override
  Future<void> markRead(String id) => markNoticeRead(store, id);
  @override
  Future<void> comment(String party, String text, {Visit? visit}) =>
      saveContactComment(store, party, text, visit: visit);

  @override
  late final VisitActions visits = WorkspaceVisits(
    store,
    _backend.authorized,
    guard,
  );
}
