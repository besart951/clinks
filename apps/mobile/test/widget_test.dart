import 'dart:async';

import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/domain/session/tokens.g.dart';
import 'package:clinks_mobile/features/shared/workspace_exit.dart';
import 'package:clinks_mobile/features/workspace/home.dart';
import 'package:clinks_mobile/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/home.dart';

class _FirstSync extends DemoRepository {
  _FirstSync(super.backend);
  final changes = StreamController<Map<String, Rows>>(sync: true);
  @override
  bool hasSynced = false;
  @override
  Stream<Map<String, Rows>> watch() => changes.stream;
}

void main() {
  testWidgets(
    'waits for the tenant sync before declaring the directory empty',
    (tester) async {
      final repo = _FirstSync(TestBackend(connected: true));
      addTearDown(repo.changes.close);
      await tester.pumpWidget(
        MobileHome(
          tools: testTools,
          backend: repo.backend,
          repository: repo,
          translate: (key) => key.split('.').last,
          onExit: (_) async => WorkspaceExit.completed,
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      repo.changes.add({});
      await tester.pump();
      await tester.tap(find.byIcon(Icons.people_outline));
      await tester.pump();
      expect(find.byType(LinearProgressIndicator), findsOneWidget);
      expect(find.text('empty_title'), findsNothing);
      repo.changes.addError(StateError('offline'));
      await tester.pump();
      expect(find.text('error_title'), findsOneWidget);
      repo.hasSynced = true;
      repo.changes.add({});
      await tester.pumpAndSettle();
      expect(find.text('empty_title'), findsOneWidget);
      repo.changes.add({
        'parties': [
          {'id': 'p', 'display_name': 'Mira Felsen'},
        ],
      });
      await tester.pump();
      expect(find.text('Mira Felsen'), findsOneWidget);
      expect(find.text('empty_title'), findsNothing);
    },
  );

  testWidgets('password visibility toggles without losing input', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: WorkspacePage()));
    final field = find.byWidgetPredicate(
      (widget) =>
          widget is TextField &&
          (widget.autofillHints?.contains(AutofillHints.password) ?? false),
    );
    expect(tester.widget<TextField>(field).obscureText, isTrue);
    await tester.enterText(field, 'example');
    await tester.tap(find.byIcon(Icons.visibility));
    await tester.pump();
    expect(tester.widget<TextField>(field).obscureText, isFalse);
    expect(tester.widget<TextField>(field).controller!.text, 'example');
    await tester.tap(find.byIcon(Icons.visibility_off));
    await tester.pump();
    expect(tester.widget<TextField>(field).obscureText, isTrue);
    expect(tester.widget<TextField>(field).controller!.text, 'example');
  });

  testWidgets('sign-in is disabled without configured origins', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: WorkspacePage()));
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
    );
  });
  test(
    'tenant switch accepts access tokens without a replacement refresh token',
    () {
      final session = SessionTokens.fromJson({
        'accessToken': 'access',
        'expiresAt': '2026-11-23T12:00:00Z',
      });
      expect(session.refreshToken, isNull);
    },
  );
}
