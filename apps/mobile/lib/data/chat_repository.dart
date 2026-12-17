import '../access.dart';
import '../models.g.dart';

typedef Conversation = ({String? visit, String? recipient});

abstract interface class ChatRepository {
  Future<List<TeamMessage>> messages(Conversation channel, String? before);
  Future<void> send(Conversation channel, String id, String text);
  Future<void> markRead(String id);
}

class RemoteChat implements ChatRepository {
  final Future<dynamic> Function(String, {RowData? body}) request;
  final void Function() guard;
  RemoteChat(this.request, this.guard);
  @override
  Future<List<TeamMessage>> messages(
    Conversation channel,
    String? before,
  ) async {
    guard();
    final uri = Uri(
      path: '/team/messages',
      queryParameters: {
        'channel': channel.visit != null
            ? 'visit'
            : channel.recipient != null
            ? 'direct'
            : 'team',
        'recipientId': ?channel.recipient,
        'appointmentId': ?channel.visit,
        'beforeId': ?before,
      },
    );
    final rows = await request(uri.toString()) as List;
    guard();
    return List.unmodifiable(rows.map((item) => TeamMessage.fromJson(item)));
  }

  @override
  Future<void> send(Conversation channel, String id, String text) async {
    guard();
    await request(
      '/team/messages',
      body: {
        'id': id,
        'recipientId': channel.recipient,
        'appointmentId': channel.visit,
        'body': text,
      },
    );
  }

  @override
  Future<void> markRead(String id) async {
    guard();
    await request('/team/messages/read', body: {'readId': id});
  }
}
