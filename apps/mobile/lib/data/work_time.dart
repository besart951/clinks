import '../common.dart';
import 'store.dart';

abstract interface class TimeRepository {
  Future<void> clockChange(String? kind, DateTime now);
  Future<void> submit(String start);
}

class LocalTime implements TimeRepository {
  final WorkspaceStore store;
  LocalTime(this.store);
  @override
  Future<void> submit(String start) async {
    await store.insert('work_time_weeks', {
      'user_id': store.grant.user,
      'week_start': start,
      'status': 'submitted',
    });
  }

  @override
  Future<void> clockChange(String? kind, DateTime now) async {
    store.guard();
    await store.db.writeTransaction((tx) async {
      final args = [store.grant.tenant.id, store.grant.user];
      final old = await tx.getOptional(
        'SELECT id,kind FROM work_time_blocks WHERE tenant_id=? AND user_id=? AND ends_at IS NULL LIMIT 1',
        args,
      );
      if (old?['kind'] == kind || old == null && kind == 'break') return;
      if (old != null) {
        await tx.execute('UPDATE work_time_blocks SET ends_at=? WHERE id=?', [
          iso(now),
          old['id'],
        ]);
      }
      if (kind != null) {
        await tx.execute(
          "INSERT INTO work_time_blocks(id,tenant_id,user_id,date,starts_at,kind,note) VALUES(?,?,?,?,?,?,'')",
          [uuid(), ...args, dayKey(now), iso(now), kind],
        );
      }
    });
  }
}
