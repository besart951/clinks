import 'dart:async';

import '../../domain/shared/dates.dart';
import '../transport.dart';
import 'outbox.dart';
import 'pending_queue.dart';

class LocalOutbox implements Outbox {
  final PendingQueue queue;
  final SendCommand send;
  final bool Function() offline;
  LocalOutbox(this.queue, this.send, this.offline);
  @override
  Future<void> accessFile(String id, String kind) async {
    await queue.addAudit({
      'entries': [
        {'partyId': id, 'file': kind, 'openedAt': iso(DateTime.now())},
      ],
    });
    unawaited(flush());
  }

  @override
  Future<void> discardRejected(String id) async {
    if (_sending != null) throw StateError('busy');
    await queue.discardRejected(id);
  }

  Future<void>? _sending;
  @override
  Future<void> flush({String? retry}) async {
    // Background ticks coalesce. An explicit retry must still run if a
    // background batch happened to be in flight when the user tapped it.
    while (_sending != null) {
      if (retry == null) return;
      try {
        await _sending;
      } catch (_) {
        // Failures belong to the request that triggered the previous batch.
      }
    }
    if (offline()) return;
    _sending = _drain(retry);
    try {
      await _sending;
    } catch (_) {
      if (retry != null) rethrow;
    } finally {
      _sending = null;
    }
  }

  Future<void> _drain(String? retry) async {
    const batchSize = 50;
    while (!offline()) {
      final list = await queue.load(batchSize, retry: retry);
      for (final item in list) {
        if (offline()) return;
        final path = switch (item.kind) {
          PendingKind.audit => '/parties/opened',
          PendingKind.sync => '/sync/write',
        };
        try {
          await send(path, body: item.body);
          await queue.complete(item.id);
        } on ApiFailure catch (e) {
          if (e.status >= 500 || e.status == 429 || e.status == 401) return;
          await queue.reject(item.id, e.message);
        }
      }
      if (retry != null || list.length < batchSize) return;
    }
  }
}
