import 'dart:async';

import 'package:clinks_mobile/features/shared/submit_button.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('form submit handles simultaneous taps and becomes reusable', (
    tester,
  ) async {
    final pending = Completer<void>();
    var writes = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SubmitButton(
            onPressed: () async {
              writes++;
              await pending.future;
            },
            child: const Text('Save'),
          ),
        ),
      ),
    );
    final button = find.text('Save');
    await tester.tap(button);
    await tester.tap(button);
    await tester.pump();
    expect(writes, 1);
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
    );
    pending.complete();
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pumpAndSettle();
    expect(writes, 2);
  });
}
