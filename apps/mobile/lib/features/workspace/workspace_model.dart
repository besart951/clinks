import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../data/workspace/ports.dart';
import '../../data/workspace/snapshot.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/contacts/directory.dart';
import '../../domain/notifications/notice.dart';
import '../../domain/session/workspace_access.dart';
import '../../domain/sync/pending_action.dart';
import '../../domain/tasks/task_item.dart';
import '../../domain/time/work_time.dart';
import '../care/care_context.dart';

/// Owns one subscription. Feature screens read typed, immutable projections.
class WorkspaceModel extends ChangeNotifier implements CareContext {
  final WorkspaceReader _reader;
  @override
  final DateTime Function() now;
  WorkspaceModel(this._reader, {this.now = DateTime.now});

  @override
  WorkspaceAccess get grant => _reader.grant;
  late WorkspaceSnapshot _snapshot = WorkspaceSnapshot(grant, const {});

  @override
  Directory get directory => _snapshot.directory;
  @override
  Agenda get agenda => _snapshot.agenda;
  TimeSheet get time => _snapshot.time;
  List<TaskItem> get tasks => _snapshot.tasks;
  List<Notice> get notices => _snapshot.notices;
  List<PendingAction> get pending => _snapshot.pending;

  bool _loading = true, _failed = false;
  bool get loading => _loading;
  bool get failed => _failed;
  StreamSubscription<WorkspaceSnapshot>? _listener;

  void start() {
    _listener ??= _reader.snapshots().listen(
      (snapshot) {
        _snapshot = snapshot;
        _loading = false;
        _failed = false;
        notifyListeners();
      },
      onError: (Object error) {
        _loading = false;
        _failed = true;
        notifyListeners();
      },
    );
  }

  @override
  void dispose() {
    unawaited(_listener?.cancel());
    super.dispose();
  }
}
