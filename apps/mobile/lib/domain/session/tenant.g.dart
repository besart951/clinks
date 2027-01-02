// Generated from packages/contracts/openapi.json. Run node tool/generate.mjs.
class TenantSummary {
  final String id;
  final String name;
  final String industry;
  final List<String> enabledModules;
  final List<String> featureFlags;
  TenantSummary.fromJson(Map<String, dynamic> json)
      : id = json['id'] as String,
        name = json['name'] as String,
        industry = json['industry'] as String,
        enabledModules = List<String>.unmodifiable(json['enabledModules'] as List),
        featureFlags = List<String>.unmodifiable((json['featureFlags'] as List? ?? const []).cast<String>());
}
