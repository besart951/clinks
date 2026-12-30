import 'package:powersync/powersync.dart';

import '../local/workspace_writes.dart';
import '../transport.dart';
import 'sqlite_queue.dart';
import 'sync_upload.dart';

/// One connector per attached database. Its credentials cannot migrate to a
/// different tenant, even if the SDK starts an upload while the old DB closes.
class WorkspaceConnector extends PowerSyncBackendConnector {
  final WorkspaceWrites writes;
  final String endpoint;
  final Future<String?> Function() token;
  final Request send;
  final bool Function() valid;

  WorkspaceConnector({
    required this.writes,
    required this.endpoint,
    required this.token,
    required this.send,
    required this.valid,
  });
  @override
  Future<PowerSyncCredentials?> getCredentialsCached() => fetchCredentials();
  @override
  Future<PowerSyncCredentials?> prefetchCredentials() => fetchCredentials();
  @override
  Future<PowerSyncCredentials?> fetchCredentials() async {
    if (!valid()) return null;
    final current = await token();
    if (current == null || !valid()) return null;
    return PowerSyncCredentials(endpoint: endpoint, token: current);
  }

  @override
  Future<void> uploadData(PowerSyncDatabase database) async {
    if (!valid()) return;
    final tx = await database.getNextCrudTransaction();
    if (tx == null || !valid()) return;
    await SyncUpload(
      saveRejection: SqliteQueue(writes, database, () {
        if (!valid()) throw StateError('Workspace changed');
      }).saveRejection,
      valid: valid,
      canUpload: () async => await token() != null,
      authorized: send,
    ).uploadTransaction(tx, database.getCrudBatch);
  }
}
