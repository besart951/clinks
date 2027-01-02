import 'package:clinks_mobile/data/local/workspace_writes.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/data/transport.dart';
import 'package:clinks_mobile/data/workspace/active.dart';
import 'package:clinks_mobile/domain/session/tenant.g.dart';
import 'package:clinks_mobile/domain/session/workspace_access.dart';
import 'package:powersync/powersync.dart';

WorkspaceAccess accessFor({
  String id = 'a',
  List<String> modules = const ['spitex', 'planner'],
  List<String> permissions = const [
    'spitex.own.read',
    'planner.write',
    'time.track',
  ],
  List<String> featureFlags = const [],
}) => WorkspaceAccess(
  tenant: TenantSummary.fromJson({
    'id': id,
    'name': 'Stille Spitex Seeland',
    'industry': 'spitex',
    'enabledModules': modules,
    'featureFlags': featureFlags,
  }),
  user: 'u',
  role: 'r',
  admin: false,
  permissions: permissions.toSet(),
  checked: DateTime.now().toUtc(),
);

class TestWorkspace implements ActiveWorkspace {
  @override
  final PowerSyncDatabase database;
  bool _closed = false;
  @override
  final WorkspaceAccess access;
  final Transport? transport;
  TestWorkspace(this.database, {this.transport, WorkspaceAccess? grant})
    : access = grant ?? accessFor();
  @override
  bool get accessValid => !_closed && access.valid(DateTime.now());
  @override
  final writes = WorkspaceWrites();
  @override
  bool get offline => transport == null;
  @override
  Future<dynamic> authorized(String path, {RowData? body}) =>
      transport!.request(path, 'test', body: body);
  Future<void> close() async {
    _closed = true;
    await database.close();
  }
}
