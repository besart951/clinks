import 'dart:async';

import 'package:clinks_mobile/data/care/care_records.dart';
import 'package:clinks_mobile/data/chat/chat_repository.dart';
import 'package:clinks_mobile/data/rows.dart';
import 'package:clinks_mobile/domain/care/records.dart';
import 'package:clinks_mobile/domain/chat/conversation.dart';
import 'package:clinks_mobile/domain/chat/team_message.g.dart';
import 'package:clinks_mobile/features/chat/chat_model.dart';
import 'package:clinks_mobile/features/shared/workspace_exit.dart';
import 'package:clinks_mobile/features/workspace/home.dart';
import 'package:clinks_mobile/l10n/strings.g.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'support/home.dart'
    show testTools, DemoCare, DemoRepository, TestBackend;

TeamMessage _message(String text) => TeamMessage.fromJson({
  'id': 'one',
  'body': text,
  'authorId': 'u',
  'author': 'Tester',
  'createdAt': '2026-11-01T00:00:00Z',
  'read': true,
});

class _Chat extends Fake implements ChatRepository {
  ({Conversation channel, String text})? sent;
  Completer<List<TeamMessage>>? nextRead;

  @override
  Future<List<TeamMessage>> messages(
    Conversation channel,
    String? before,
  ) async {
    final response = nextRead;
    nextRead = null;
    return response == null ? <TeamMessage>[] : await response.future;
  }

  @override
  Future<void> send(Conversation channel, String id, String text) async {
    sent = (channel: channel, text: text);
  }
}

class _Records extends DemoCare {
  final reports = Completer<Rows>();
  @override
  Stream<List<CareRecord>> records(
    RecordKind kind,
    String party, {
    String? visit,
  }) => switch (kind) {
    RecordKind.medication => Stream.value(
      decodeRecords(kind, [
        {
          'valid_from': '2020-01-01',
          'name': 'Beispiel A',
          'dose_morning': '–',
          'dose_noon': '–',
          'dose_evening': '–',
          'dose_night': '–',
        },
      ]),
    ),
    RecordKind.spitexNotes => reports.future.asStream().map(
      (rows) => decodeRecords(kind, rows),
    ),
    _ => const Stream.empty(),
  };
}

class _WithData extends DemoRepository {
  _WithData(super.backend);
  final _care = _Records();
  @override
  _Records get care => _care;
  final _chat = _Chat();
  @override
  _Chat get chat => _chat;
  @override
  Stream<Map<String, Rows>> watch() => super.watch().map(
    (rows) => {
      ...rows,
      'notifications': [
        for (final id in ['1', '2', '3'])
          {'id': id, 'message': 'Termin $id', 'is_read': 0},
      ],
      'users': [
        {'id': 'other', 'first_name': 'Mia', 'last_name': 'Muster'},
      ],
    },
  );
}

TestBackend _session() => TestBackend(connected: true);

Future<_WithData> _showWorkspace(
  WidgetTester tester, {
  bool english = false,
}) async {
  final repo = _WithData(_session());
  await tester.pumpWidget(
    MobileHome(
      tools: testTools,
      backend: repo.backend,
      repository: repo,
      translate: (k) => labels[k]![english ? 1 : 0],
      onExit: (_) async => WorkspaceExit.completed,
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

void main() {
  test(
    'chat polls run one at a time and preserve sent history when offline',
    () async {
      final repo = _Chat();
      final model = ChatModel(repo, null);
      addTearDown(model.dispose);
      final delayed = Completer<List<TeamMessage>>();
      repo.nextRead = delayed;
      final poll = model.refresh();
      final sentPage = Completer<List<TeamMessage>>();
      repo.nextRead = sentPage;
      await model.refresh();
      expect(repo.nextRead, same(sentPage));
      expect(model.busy, isFalse);
      sentPage.complete([_message('Gesendet')]);
      expect(await model.send('Gesendet'), isTrue);
      delayed.complete([]);
      await poll;
      expect(model.rows.single.body, 'Gesendet');

      final offline = Completer<List<TeamMessage>>();
      repo.nextRead = offline;
      final update = model.refresh();
      offline.completeError(TimeoutException('offline'));
      await update;
      expect(model.failed, isTrue);
      expect(model.rows.single.body, 'Gesendet');
      await model.refresh();
      expect(model.failed, isFalse);
      expect(model.rows, isEmpty);
    },
  );

  testWidgets('open record actions follow the system theme', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await _showWorkspace(tester);
    final open = find.text('Öffnen');
    await tester.ensureVisible(open);
    await tester.tap(open);
    await tester.pumpAndSettle();
    final action = find.byIcon(Icons.phone);
    for (final mode in [Brightness.dark, Brightness.light, Brightness.dark]) {
      tester.platformDispatcher.platformBrightnessTestValue = mode;
      await tester.pumpAndSettle();
      final theme = Theme.of(tester.element(action));
      expect(theme.brightness, mode);
      expect(tester.widget<Icon>(action).color, theme.colorScheme.primary);
    }
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'chat keeps focus and ignores late replies from a previous channel',
    (tester) async {
      final repo = await _showWorkspace(tester);
      await tester.tap(find.byIcon(Icons.grid_view_rounded).last);
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.forum_outlined));
      await tester.pumpAndSettle();
      final field = find.byType(TextField);
      await tester.enterText(field, 'Mein Entwurf');
      await tester.tap(find.text('Team').hitTestable());
      await tester.pumpAndSettle();
      await tester.tap(find.text('Team').hitTestable().last);
      await tester.pumpAndSettle();
      expect(find.text('Mein Entwurf'), findsOneWidget);
      await tester.showKeyboard(field);
      final delayed = Completer<List<TeamMessage>>();
      repo.chat.nextRead = delayed;
      await tester.pump(const Duration(seconds: 8));
      await tester.pump();
      expect(repo.chat.nextRead, isNull);
      expect(tester.testTextInput.isVisible, isTrue);
      expect(find.text('Mein Entwurf'), findsOneWidget);
      await tester.tap(find.text('Team').hitTestable());
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mia Muster').hitTestable());
      await tester.pumpAndSettle();
      expect(find.text('Mein Entwurf'), findsNothing);
      await tester.enterText(field, 'Hoi Mia');
      delayed.complete([_message('Für das ganze Team')]);
      await tester.pumpAndSettle();
      expect(find.text('Für das ganze Team'), findsNothing);
      expect(tester.testTextInput.isVisible, isTrue);
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(repo.chat.sent?.channel, const Conversation.direct('other'));
      expect(repo.chat.sent?.text, 'Hoi Mia');
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets('switching records clears the other tab before new rows arrive', (
    tester,
  ) async {
    final repo = await _showWorkspace(tester);
    Future<void> select(String label) async {
      final target = find.text(label);
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pump();
    }

    await select('Öffnen');
    await tester.pumpAndSettle();
    expect(find.text('126'), findsWidgets);
    await select('Medikation');
    await tester.pumpAndSettle();
    expect(find.text('Beispiel A'), findsOneWidget);
    await select('Berichte');
    expect(tester.takeException(), isNull);
    expect(find.text('Beispiel A'), findsNothing);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    repo.care.reports.complete([
      {'date': '2026-12-01', 'subjective': 'Hausbesuch'},
    ]);
    await tester.pumpAndSettle();
    expect(find.text('Hausbesuch'), findsOneWidget);
    await select('Medikation');
    expect(tester.takeException(), isNull);
    expect(find.text('Hausbesuch'), findsNothing);
    await tester.pumpAndSettle();
    expect(find.text('Beispiel A'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('a tall landscape keyboard leaves the draft readable', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.25;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetViewInsets);
    addTearDown(tester.view.resetPadding);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final repo = await _showWorkspace(tester, english: true);
    await tester.tap(find.byIcon(Icons.grid_view_rounded).last);
    await tester.pumpAndSettle();
    await tester.tap(find.byIcon(Icons.forum_outlined));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Mobile Test');
    // Android 16 with the keyboard and suggestion bar visible after rotation.
    tester.view.physicalSize = const Size(800, 360);
    tester.view.padding = const FakeViewPadding(top: 28, left: 42);
    tester.view.viewInsets = const FakeViewPadding(bottom: 238);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final field = find.byType(EditableText);
    final editable = tester.state<EditableTextState>(field).renderEditable;
    expect(
      editable.size.height,
      greaterThanOrEqualTo(editable.preferredLineHeight),
    );
    expect(tester.testTextInput.isVisible, isTrue);
    expect(find.text('Team').hitTestable(), findsOneWidget);
    expect(find.text('Mobile Test'), findsOneWidget);
    expect(
      tester.getSize(find.byType(TextField)).height,
      greaterThanOrEqualTo(44),
    );
    expect(
      tester.getSize(find.byType(DropdownButtonFormField<String>)).height,
      greaterThanOrEqualTo(44),
    );
    tester.testTextInput.enterText('Mobile Test Rotation');
    await tester.pump();
    expect(find.text('Mobile Test Rotation'), findsOneWidget);
    final send = find.byIcon(Icons.send);
    final button = find.ancestor(of: send, matching: find.byType(IconButton));
    expect(tester.getSize(button).shortestSide, greaterThanOrEqualTo(44));
    expect(tester.getRect(button).bottom, lessThanOrEqualTo(122));
    await tester.tap(send);
    await tester.pumpAndSettle();
    expect(repo.chat.sent?.text, 'Mobile Test Rotation');
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
    'landscape keyboard keeps the chosen recipient, draft and send button visible',
    (tester) async {
      tester.view.physicalSize = const Size(720, 390);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetViewInsets);
      final repo = await _showWorkspace(tester);
      await tester.tap(find.byIcon(Icons.grid_view_rounded).last);
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.forum_outlined));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Team').hitTestable());
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mia Muster').hitTestable());
      await tester.pumpAndSettle();
      const body = 'Hoi Mia.\nIch bin unterwegs.\nBis gleich.';
      await tester.enterText(find.byType(TextField), body);
      tester.view.viewInsets = const FakeViewPadding(bottom: 178);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('Mia Muster').hitTestable(), findsOneWidget);
      expect(find.byTooltip('Mia Muster'), findsOneWidget);
      expect(find.text(body), findsOneWidget);
      expect(tester.testTextInput.isVisible, isTrue);
      final send = find.byIcon(Icons.send);
      expect(tester.getRect(send).bottom, lessThanOrEqualTo(390 - 178));
      await tester.tap(send);
      await tester.pumpAndSettle();
      expect(repo.chat.sent?.channel, const Conversation.direct('other'));
      expect(repo.chat.sent?.text, body);
      expect(find.text(body), findsNothing);
      tester.view.resetViewInsets();
      await tester.pumpAndSettle();
      expect(find.text('Mia Muster').hitTestable(), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  for (final english in [false, true]) {
    final contacts = english ? 'Contacts' : 'Kontakte';
    testWidgets(
      '$contacts keeps its active tab and the full name when opening a small-screen record',
      (tester) async {
        tester.view.physicalSize = const Size(320, 720);
        tester.view.devicePixelRatio = 1;
        tester.platformDispatcher.textScaleFactorTestValue = 1.25;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await _showWorkspace(tester, english: english);
        expect(
          find.descendant(of: find.byType(AppBar), matching: find.text('3')),
          findsOneWidget,
        );
        final nav = find.byType(NavigationBar);
        final tab = find.descendant(of: nav, matching: find.text(contacts));
        final tabRect = tester.getRect(
          find.ancestor(of: tab, matching: find.byType(NavigationDestination)),
        );
        expect(tabRect.shortestSide, greaterThanOrEqualTo(48));
        await tester.tap(tab);
        await tester.pumpAndSettle();
        expect(tester.widget<NavigationBar>(nav).selectedIndex, 3);
        final colors = Theme.of(tester.element(nav)).colorScheme;
        expect(tester.widget<Text>(tab).style?.color, colors.primary);
        final name = find.text('Elisabeth Muster-Blumenstein');
        expect(name, findsOneWidget);
        expect(find.text('EM'), findsOneWidget);
        await tester.tap(name);
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(AppBar),
            matching: find.text(contacts),
          ),
          findsOneWidget,
        );
        expect(name, findsOneWidget);
        expect(find.text('EM'), findsOneWidget);
        final number = find.text('+41 79 000 00 00');
        expect(number, findsOneWidget);
        final call = find.ancestor(
          of: number,
          matching: find.byWidgetPredicate((w) => w is FilledButton),
        );
        expect(tester.getSize(call).height, greaterThanOrEqualTo(44));
        expect(tester.getSize(call).width, greaterThanOrEqualTo(250));
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(tester.widget<NavigationBar>(nav).selectedIndex, 3);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      },
    );
  }
}
