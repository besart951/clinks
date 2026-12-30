// Generated from packages/contracts/openapi.json. Run node tool/generate.mjs.
class SessionTokens {
  final String accessToken;
  final String? scopeKey;
  final String expiresAt;
  final String? refreshToken;
  SessionTokens.fromJson(Map<String, dynamic> json)
      : accessToken = json['accessToken'] as String,
        scopeKey = json['scopeKey'] as String?,
        expiresAt = json['expiresAt'] as String,
        refreshToken = json['refreshToken'] as String?;
}
