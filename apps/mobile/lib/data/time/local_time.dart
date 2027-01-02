import '../../domain/shared/dates.dart';
import '../../domain/time/work_time.dart';
import '../local/records.dart';
import '../rows.dart';

import 'time_repository.dart';

class LocalTime implements TimeRepository {
  final Transactions _transactions;
  LocalTime(this._transactions);
  @override
  Future<void> submit(String start) => _transactions.write((rows) async {
    final submitted = await rows.first(
      'work_time_weeks',
      'user_id=? AND week_start=?',
      [rows.grant.user, start],
    );
    if (submitted != null) return;
    await rows.insert('work_time_weeks', {
      'user_id': rows.grant.user,
      'week_start': start,
      'status': 'submitted',
    });
  });

  @override
  Future<void> clockChange(
    String? kind,
    DateTime now, {
    StampLocation? location,
  }) => _transactions.write((rows) async {
    final user = rows.grant.user;
    final old = await rows.first(
      'work_time_blocks',
      'user_id=? AND ends_at IS NULL',
      [user],
    );
    if (old?['kind'] == kind || old == null && kind == 'break') return;
    if (old != null) {
      await rows.update('work_time_blocks', old.id, {
        'ends_at': iso(now),
        if (location != null) ...{
          'end_lat': location.lat,
          'end_lng': location.lng,
          if (location.accuracyM != null) 'end_accuracy_m': location.accuracyM,
        },
      });
    }
    if (kind != null) {
      await rows.insert('work_time_blocks', {
        'user_id': user,
        'date': dayKey(now),
        'starts_at': iso(now),
        'kind': kind,
        'note': '',
        if (location != null) ...{
          'start_lat': location.lat,
          'start_lng': location.lng,
          if (location.accuracyM != null)
            'start_accuracy_m': location.accuracyM,
        },
      });
    }
  });
}
