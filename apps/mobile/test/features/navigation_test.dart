import 'dart:async';

import 'package:clinks_mobile/data/api_failure.dart';
import 'package:clinks_mobile/features/shared/navigation.dart';
import 'package:clinks_mobile/features/shared/workspace_exit.dart';
import 'package:clinks_mobile/features/workspace/home.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/home.dart';

class _Offline extends TestBackend {
  @override
  Future<bool> hasPending() async => true;
}

void main() {
  testWidgets(
    'delayed actions and pages cannot cross a lock or workspace change',
    (tester) async {
      var locked = false, expired = false;
      final nav = WorkspaceNavigation((key) => key, () {
        if (expired) throw StateError('expired');
      }, () => locked);
      await tester.pumpWidget(
        MaterialApp(
          navigatorKey: nav.navigator,
          scaffoldMessengerKey: nav.messenger,
          home: const Scaffold(body: Text('home')),
        ),
      );
      final action = Completer<void>();
      final result = nav.run(() => action.future);
      locked = true;
      action.completeError(ApiFailure('sensitive', 409));
      expect(await result, false);
      locked = false;
      await tester.pumpAndSettle();
      expect(find.text('sensitive'), findsNothing);
      final page = nav.page<String>(const Scaffold(body: Text('page')));
      await tester.pumpAndSettle();
      expect(find.text('page'), findsOneWidget);
      expired = true;
      nav.navigator.currentState!.pop('previous');
      expect(await page, isNull);
      await tester.pumpAndSettle();
      expect(await nav.run(() async => fail('wrong workspace')), false);
      expect(
        await nav.sheet<String>((_) => throw StateError('never built')),
        isNull,
      );
    },
  );

  for (final lateWrite in [true, false]) {
    testWidgets(
      'lock screen keeps pending changes visible when sign-out is blocked (late write $lateWrite)',
      (tester) async {
        final backend = lateWrite ? TestBackend() : _Offline();
        await tester.pumpWidget(
          MobileHome(
            tools: testTools,
            backend: backend,
            repository: DemoRepository(backend),
            translate: (key) => key,
            onExit: (_) async =>
                lateWrite ? WorkspaceExit.pending : fail('pending writes'),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text('ui.sign_out'));
        await tester.pumpAndSettle();
        expect(find.text('ui.mobile.signout_pending'), findsOneWidget);
        expect(find.text('ui.mobile.unlock'), findsOneWidget);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
}
