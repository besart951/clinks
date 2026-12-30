import 'dart:async';

import 'package:clinks_mobile/data/dictation/ports.dart';
import 'package:clinks_mobile/features/dictation/voice_model.dart';
import 'package:clinks_mobile/features/dictation/voice_page.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class _Input implements SpeechInput {
  int cleared = 0;
  int transcribed = 0;
  Completer<bool>? permission;
  @override
  Future<void> clear() async => cleared++;
  @override
  Future<bool> start() async => await permission?.future ?? true;
  @override
  Future<String> transcribe() async {
    transcribed++;
    return 'Keine Veränderung 1,5';
  }
}

class _Models extends Fake implements LanguageModels {
  @override
  Future<bool> installed(LanguageModel model) async => true;
}

void main() {
  late _Input input;
  late VoiceTools tools;
  setUp(() {
    input = _Input();
    tools = (
      input: input,
      models: _Models(),
      correct: (text) async => text.replaceFirst('1,5', '5'),
    );
  });

  testWidgets(
    'a rejected save keeps the text for retry and ignores double taps',
    (tester) async {
      final pending = Completer<bool>();
      final attempts = <String>[];
      await tester.pumpWidget(
        MaterialApp(
          home: VoicePage(
            t: (key) => key,
            create: () => tools,
            confirm: (draft) {
              attempts.add(draft);
              return pending.future;
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), '  Nachricht  ');
      await tester.pump();
      final submit = find.widgetWithText(FilledButton, 'confirm');
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.tap(submit);
      await tester.pump();
      expect(attempts, ['Nachricht']);
      expect(tester.widget<TextField>(find.byType(TextField)).enabled, isFalse);
      pending.complete(false);
      await tester.pumpAndSettle();
      expect(find.text('  Nachricht  '), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).enabled, isTrue);
      await tester.enterText(find.byType(TextField), 'Korrektur');
      await tester.pumpAndSettle();
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(attempts, ['Nachricht', 'Korrektur']);
    },
  );

  testWidgets(
    'recording stops at 28 seconds and changed numbers require manual editing',
    (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: VoicePage(t: (key) => key, create: () => tools),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('dictate'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 27));
      expect(find.text('stop'), findsOneWidget);
      expect(input.transcribed, 0);
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expect(input.transcribed, 1);
      expect(find.text('Keine Veränderung 1,5'), findsOneWidget);
      await tester.ensureVisible(find.text('correct'));
      await tester.tap(find.text('correct'));
      await tester.pumpAndSettle();
      expect(find.text('blocked'), findsOneWidget);
      expect(find.text('confirm'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Abgeklärt');
      await tester.pump();
      expect(find.text('proposal'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      expect(input.cleared, 1);
    },
  );

  test('a permission grant after closing the page releases the microphone exactly once', () async {
    input.permission = Completer<bool>();
    final model = VoiceModel(tools);
    await model.load();
    final start = model.toggle();
    model.dispose();
    input.permission!.complete(true);
    await start;
    expect(input.cleared, 1);
    expect(input.transcribed, 0);
  });
  test(
    'a pause during the microphone prompt cannot leave a recording running',
    () async {
      input.permission = Completer<bool>();
      final model = VoiceModel(tools);
      addTearDown(model.dispose);
      await model.load();
      final start = model.toggle();
      model.pause();
      input.permission!.complete(true);
      await start;
      expect(model.recording, false);
      expect(input.transcribed, 1);
    },
  );
}
