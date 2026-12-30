import '../../domain/sync/pending_action.dart';
import '../local/record_source.dart';
import '../rows.dart';

const pendingSource = RecordSource('pending_actions', [
  'id',
  'kind',
  'failure',
]);

List<PendingAction> readPending(Rows rows) => List.unmodifiable([
  for (final row in rows)
    (
      id: row.id,
      discardable: row['kind'] == 'sync' && row['failure'] != null,
      failure: row.optionalText('failure'),
    ),
]);
