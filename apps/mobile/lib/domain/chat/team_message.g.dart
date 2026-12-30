// Generated from packages/contracts/openapi.json. Run node tool/generate.mjs.
class TeamMessage {
  final String id;
  final String body;
  final String? recipientId;
  final String? appointmentId;
  final String authorId;
  final String author;
  final String createdAt;
  final bool read;
  TeamMessage.fromJson(Map<String, dynamic> json)
      : id = json['id'] as String,
        body = json['body'] as String,
        recipientId = json['recipientId'] as String?,
        appointmentId = json['appointmentId'] as String?,
        authorId = json['authorId'] as String,
        author = json['author'] as String,
        createdAt = json['createdAt'] as String,
        read = json['read'] as bool;
}
