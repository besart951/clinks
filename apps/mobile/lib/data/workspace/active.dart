import 'package:powersync/powersync.dart';

import '../../domain/session/workspace_access.dart';
import '../local/workspace_writes.dart';
import '../rows.dart';

abstract interface class ActiveWorkspace {
  PowerSyncDatabase get database;
  WorkspaceAccess get access;
  bool get accessValid;
  WorkspaceWrites get writes;
  bool get offline;
  Future<Object?> authorized(String path, {RowData? body});
}

Future<bool> pendingChanges(PowerSyncDatabase? database) async =>
    database != null &&
    ((await database.getNextCrudTransaction()) != null ||
        (await database.getOptional(
              'SELECT id FROM pending_actions LIMIT 1',
            )) !=
            null);
