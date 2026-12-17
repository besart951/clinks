import 'dart:async';
import 'dart:convert';

import 'transport.dart';
import '../access.dart';
import '../common.dart';
import 'store.dart';

abstract interface class Outbox {
  Future<void> flush({String? retry});
  Future<void> accessFile(String id, String kind);
  Future<void> discardRejected(String id);
}

class LocalOutbox implements Outbox {
  final WorkspaceStore store;
  final Future<dynamic> Function(String, {RowData? body}) send;
  final bool Function() offline;
  LocalOutbox(this.store, this.send, this.offline);
  @override
  Future<void> accessFile(String id, String kind) async {
    store.guard();
    await store.db.execute(
      "INSERT INTO pending_actions (id,kind,payload) VALUES (?,'audit',?)",
      [
        uuid(),
        jsonEncode({
          'entries': [
            {'partyId': id, 'file': kind, 'openedAt': iso(DateTime.now())},
          ],
        }),
      ],
    );
    unawaited(flush());
  }

  @override
  Future<void> discardRejected(String id) async {
    store.guard();
    if (_sending) throw StateError('busy');
    await store.db.execute(
      "DELETE FROM pending_actions WHERE id=? AND kind='sync' AND failure IS NOT NULL",
      [id],
    );
  }

  bool _sending = false;
  @override
  Future<void> flush({String? retry}) async {
    if (_sending || offline()) return;
    _sending = true;
    try {
      store.guard();
      final list = await store.db.getAll(
        retry == null
            ? "SELECT * FROM pending_actions WHERE failure IS NULL LIMIT 50"
            : 'SELECT * FROM pending_actions WHERE id=?',
        [?retry],
      );
      for (final item in list) {
        store.guard();
        try {
          await send(
            item['kind'] == 'audit' ? '/parties/opened' : '/sync/write',
            body: jsonDecode(item['payload'] as String),
          );
          await store.db.execute('DELETE FROM pending_actions WHERE id=?', [
            item['id'],
          ]);
        } on ApiFailure catch (e) {
          if (e.status >= 500 || e.status == 429) return;
          await store.db.execute(
            'UPDATE pending_actions SET failure=? WHERE id=?',
            [e.message, item['id']],
          );
        }
      }
    } catch (_) {
      if (retry != null) rethrow;
    } finally {
      _sending = false;
    }
  }
}
