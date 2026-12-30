import '../../domain/chat/conversation.dart';
import '../../domain/chat/team_message.g.dart';

abstract interface class ChatRepository {
  Future<List<TeamMessage>> messages(Conversation channel, String? before);
  Future<void> send(Conversation channel, String id, String text);
  Future<void> markRead(String id);
}
