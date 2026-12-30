/// A handoff, private thread or the workspace team. A message cannot belong
/// to both a visit and a direct conversation.
final class Conversation {
  final String? recipient;
  final String? visit;

  const Conversation.team() : recipient = null, visit = null;
  const Conversation.direct(String userId) : recipient = userId, visit = null;
  const Conversation.handoff(String visitId)
    : recipient = null,
      visit = visitId;

  @override
  bool operator ==(Object other) =>
      other is Conversation &&
      recipient == other.recipient &&
      visit == other.visit;

  @override
  int get hashCode => Object.hash(recipient, visit);
}
