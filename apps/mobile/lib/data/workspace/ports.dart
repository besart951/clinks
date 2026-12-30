import '../../domain/agenda/agenda.dart';
import '../../domain/session/workspace_access.dart';
import '../agenda/visit_actions.dart';
import '../capture/capture_writer.dart';
import '../care/care_repository.dart';
import '../chat/chat_repository.dart';
import '../sync/outbox.dart';
import '../tasks/task_repository.dart';
import '../time/time_repository.dart';
import 'snapshot.dart';

abstract interface class WorkspaceReader {
  WorkspaceAccess get grant;
  Stream<WorkspaceSnapshot> snapshots();
}

abstract interface class SyncStatusReader {
  bool get connected;
  bool get hasSynced;
  Stream<Object?> get statusStream;
  Future<int> pendingWrites();
}

/// Assembled once per database. Individual features receive only their own ports.
abstract interface class WorkspaceServices
    implements WorkspaceReader, SyncStatusReader {
  void guard();
  CaptureWriter get capture;
  TaskRepository get tasks;
  TimeRepository get time;
  CareRepository get care;
  ChatRepository get chat;
  Outbox get outbox;
  Future<void> markRead(String id);
  Future<void> comment(String party, String text, {Visit? visit});
  VisitActions get visits;
}
