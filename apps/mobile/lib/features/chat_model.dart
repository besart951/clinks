import 'package:flutter/foundation.dart';

import '../common.dart';
import '../models.g.dart';
import '../data/chat_repository.dart';

class ChatModel extends ChangeNotifier {
  final ChatRepository repo;
  Conversation _channel;
  String? get recipient => _channel.recipient;
  ChatModel(this.repo, String? visit)
    : _channel = (visit: visit, recipient: null);
  List<TeamMessage> rows = const [];
  bool busy = false, failed = false, _disposed = false;
  bool _refreshing = false;
  int _revision = 0;
  String? before;
  ({String id, String text, Conversation channel})? _pending;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  Future<void> select(String? recipient) async {
    if (busy) return;
    _channel = (visit: null, recipient: recipient);
    before = null;
    rows = const [];
    _pending = null;
    await load();
  }

  // Background reads keep the composer active. A foreground action can
  // supersede this snapshot even if it ends on the same channel and page.
  Future<void> refresh() async {
    if (_disposed || _refreshing || busy) return;
    _refreshing = true;
    final revision = _revision;
    List<TeamMessage>? updated;
    try {
      updated = await repo.messages(_channel, before);
    } catch (_) {
      // Keep the last successful history while showing the offline hint.
    } finally {
      _refreshing = false;
    }
    if (_disposed || revision != _revision) return;
    failed = updated == null;
    if (updated != null) rows = updated;
    notifyListeners();
  }

  Future<bool> load({
    String? read,
    String? text,
    bool older = false,
    bool newest = false,
  }) async {
    if (busy || _disposed) return false;
    _revision++;
    busy = true;
    notifyListeners();
    bool sent = false;
    try {
      if (text != null) {
        final prior = _pending;
        if (prior == null || prior.channel != _channel || prior.text != text) {
          _pending = (id: uuid(), text: text, channel: _channel);
        }
        await repo.send(_channel, _pending!.id, text);
        _pending = null;
        sent = true;
      } else if (read != null) {
        await repo.markRead(read);
      }
      final cursor = older
          ? rows.last.id
          : newest || sent
          ? null
          : before;
      rows = await repo.messages(_channel, cursor);
      before = cursor;
      failed = false;
    } catch (_) {
      failed = true;
    } finally {
      busy = false;
      if (!_disposed) notifyListeners();
    }
    return sent;
  }
}
