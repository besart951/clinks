import '../local/records.dart';

Future<void> markNoticeRead(Transactions transactions, String id) =>
    transactions.write((rows) async {
      final current = await rows.first('notifications', 'id=? AND user_id=?', [
        id,
        rows.grant.user,
      ]);
      if (current == null || current['is_read'] == 1) return;
      await rows.update('notifications', id, {'is_read': 1});
    });
