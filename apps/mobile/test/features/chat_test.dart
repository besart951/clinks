import 'dart:async';

import 'package:clinks_mobile/data/chat/chat_repository.dart';
import 'package:clinks_mobile/domain/chat/conversation.dart';
import 'package:clinks_mobile/domain/chat/team_message.g.dart';
import 'package:clinks_mobile/domain/contacts/directory.dart';
import 'package:clinks_mobile/features/chat/chat_model.dart';
import 'package:clinks_mobile/features/chat/chat_page.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class _Chat implements ChatRepository {
  final deliveries = <String>[];
  int requested = 0;
  bool failRead = false;
  Completer<void>? sending;

  @override
  Future<List<TeamMessage>> messages(
    Conversation channel,
    String? before,
  ) async {
    requested++;
    if (failRead) throw StateError('offline');
    return const [];
  }

  @override
  Future<void> send(Conversation channel, String id, String text) async {
    deliveries.add(id);
    await sending?.future;
  }

  @override
  Future<void> markRead(String id) async {}
}

void main() {
  test(
    'an acknowledged draft is never retried when only the read failed',
    () async {
      final repo = _Chat()..failRead = true;
      var counter = 0;
      final model = ChatModel(repo, null, newId: () => 'id-${++counter}');
      addTearDown(model.dispose);
      expect(await model.send('Hello'), true);
      expect(model.failed, true);
      repo.failRead = false;
      expect(await model.send('Hello'), true);
      expect(repo.deliveries, ['id-1', 'id-2']);
      expect(model.failed, false);
    },
  );

  test('ignores empty messages and repeated taps and does not reload a closed chat', () async {
    final repo = _Chat()..sending = Completer<void>();
    final model = ChatModel(repo, null);
    expect(await model.send('   '), false);
    await model.older();
    final first = model.send('Hello');
    expect(await model.send('Hello'), false);
    model.dispose();
    repo.sending!.complete();
    expect(await first, true);
    expect(repo.requested, 0);
    expect(repo.deliveries, hasLength(1));
  });

  test('reselecting the same conversation preserves an unconfirmed message identity', () async {
    final repo = _Chat();
    var ids = 0;
    final vm = ChatModel(repo, null, newId: () => 'id-${++ids}');
    addTearDown(vm.dispose);
    await vm.select('mia');
    final gate = repo.sending = Completer<void>();
    final sending = vm.send('Guten Tag');
    gate.completeError(TimeoutException('offline'));
    expect(await sending, isFalse);
    repo.sending = null;
    await vm.select('mia');
    expect(await vm.send('Guten Tag'), isTrue);
    expect(repo.deliveries, ['id-1', 'id-1']);
  });

  test(
    'a visit handoff cannot be redirected into a private conversation',
    () async {
      final repo = _Chat();
      final vm = ChatModel(repo, 'visit');
      addTearDown(vm.dispose);
      await vm.select('mia');
      expect(vm.recipient, isNull);
      expect(repo.requested, 0);
    },
  );

  Future<void> openChat(
    WidgetTester tester,
    _Chat repo,
    Future<String?> Function() dictate,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: ChatPage(
          repo: repo,
          directory: Directory({}, const [
            (id: 'mia', name: 'Mia'),
          ], hasRoles: false),
          dictate: dictate,
          t: (key) => key,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('two quick taps send and clear the current draft just once', (
    tester,
  ) async {
    final repo = _Chat()..sending = Completer<void>();
    await openChat(tester, repo, () async => null);
    await tester.enterText(find.byType(TextField), 'Frage');
    await tester.tap(find.byTooltip('send'));
    await tester.tap(find.byTooltip('send'));
    repo.sending!.complete();
    await tester.pumpAndSettle();
    expect(repo.deliveries, hasLength(1));
    expect(find.text('Frage'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'a late dictation belongs only to the original conversation opening',
    (tester) async {
      final pending = Completer<String?>();
      await openChat(tester, _Chat(), () => pending.future);
      await tester.tap(find.byTooltip('dictate'));
      for (final name in ['Mia', 'team']) {
        await tester.tap(find.byType(DropdownButtonFormField<String>));
        await tester.pumpAndSettle();
        await tester.tap(find.text(name).last);
        await tester.pumpAndSettle();
      }
      pending.complete('Original');
      await tester.pumpAndSettle();
      expect(find.text('Original'), findsNothing);
      await tester.tap(find.byTooltip('dictate'));
      await tester.pumpAndSettle();
      expect(find.text('Original'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
