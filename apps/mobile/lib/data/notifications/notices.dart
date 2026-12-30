import '../../domain/notifications/notice.dart';
import '../local/record_source.dart';
import '../rows.dart';

const noticeSource = RecordSource('notifications', [
  'id',
  'message',
  'is_read',
], own: true);

List<Notice> readNotices(Rows rows) => List.unmodifiable([
  for (final row in rows)
    (id: row.id, read: row['is_read'] == 1, message: row['message']),
]);
