import 'package:flutter/foundation.dart';

import '../../data/chat/chat_repository.dart';
import '../../data/ids.dart';
import '../../domain/chat/conversation.dart';
import '../../domain/chat/team_message.g.dart';

class ChatModel extends ChangeNotifier {
  final ChatRepository repo;
  Conversation _channel;
  String? get recipient => _channel.recipient;
  final String Function() newId;
  ChatModel(this.repo, String? visit, {this.newId = uuid})
    : _channel = visit == null
          ? const Conversation.team()
          : Conversation.handoff(visit);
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

  bool canSelect(String? recipient) =>
      !_disposed &&
      !busy &&
      _channel.visit == null &&
      _channel.recipient != recipient;

  bool get canLoadOlder => rows.length == 100;

  Future<void> select(String? recipient) async {
    if (!canSelect(recipient)) return;
    _channel = recipient == null
        ? const Conversation.team()
        : Conversation.direct(recipient);
    before = null;
    rows = const [];
    _pending = null;
    await latest();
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

  Future<void> latest() => _perform(() => _loadPage(null));

  Future<void> older() async {
    if (rows.isEmpty) return;
    await _perform(() => _loadPage(rows.last.id));
  }

  Future<void> markRead(String id) => _perform(() async {
    await repo.markRead(id);
    await _loadPage(before);
  });

  /// A successful delivery clears the composer even if the next read fails.
  /// A failed delivery retains its id only for a retry of that same draft.
  Future<bool> send(String input) async {
    final text = input.trim();
    if (text.isEmpty) return false;
    var sent = false;
    await _perform(() async {
      final prior = _pending;
      final draft =
          prior != null && prior.channel == _channel && prior.text == text
          ? prior
          : (id: newId(), text: text, channel: _channel);
      _pending = draft;
      await repo.send(draft.channel, draft.id, draft.text);
      _pending = null;
      sent = true;
      await _loadPage(null);
    });
    return sent;
  }

  Future<void> _loadPage(String? cursor) async {
    if (_disposed) return;
    final messages = await repo.messages(_channel, cursor);
    if (_disposed) return;
    rows = messages;
    before = cursor;
  }

  Future<void> _perform(Future<void> Function() operation) async {
    if (busy || _disposed) return;
    _revision++;
    busy = true;
    notifyListeners();
    try {
      await operation();
      failed = false;
    } catch (_) {
      failed = true;
    } finally {
      busy = false;
      if (!_disposed) notifyListeners();
    }
  }
}
