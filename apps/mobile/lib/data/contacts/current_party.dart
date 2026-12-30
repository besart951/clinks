import '../../domain/shared/record_unavailable.dart';
import '../local/records.dart';

/// A general contact action needs an active full contact card.
Future<void> requireActiveParty(RecordReader rows, String id) async {
  final full = await rows.first('parties', 'id=?', [id]);
  if (full == null || full['archived'] == 1) throw RecordUnavailable();
}
