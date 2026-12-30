import 'dart:async';

import '../rows.dart';

/// One subscription per projection. Keep unaffected lists intact and emit only
/// after all initial queries have returned. Cancellation also closes every watch.
Stream<Map<String, Rows>> combineRows(Map<String, Stream<Rows>> sources) {
  final cache = <String, Rows>{};
  final subscriptions = <StreamSubscription<Rows>>[];
  late StreamController<Map<String, Rows>> stream;
  stream = StreamController(
    onListen: () {
      for (final entry in sources.entries) {
        subscriptions.add(
          entry.value.listen((rows) {
            cache[entry.key] = rows;
            if (cache.length == sources.length) {
              stream.add(Map.unmodifiable(cache));
            }
          }, onError: stream.addError),
        );
      }
    },
    onCancel: () async {
      await Future.wait(subscriptions.map((s) => s.cancel()));
    },
  );
  return stream.stream;
}
