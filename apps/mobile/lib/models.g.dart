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

class SessionTokens {
  final String accessToken;
  final String expiresAt;
  final String? refreshToken;
  SessionTokens.fromJson(Map<String, dynamic> json)
      : accessToken = json['accessToken'] as String,
        expiresAt = json['expiresAt'] as String,
        refreshToken = json['refreshToken'] as String?;
}

class TenantSummary {
  final String id;
  final String name;
  final String industry;
  final List<String> enabledModules;
  TenantSummary.fromJson(Map<String, dynamic> json)
      : id = json['id'] as String,
        name = json['name'] as String,
        industry = json['industry'] as String,
        enabledModules = List<String>.from(json['enabledModules'] as List);
}
