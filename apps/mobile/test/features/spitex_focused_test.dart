import 'package:clinks_mobile/domain/session/tenant.g.dart';
import 'package:clinks_mobile/domain/session/workspace_access.dart';
import 'package:clinks_mobile/features/shared/workspace_tab.dart';
import 'package:clinks_mobile/features/workspace/home.dart';
import 'package:clinks_mobile/features/workspace/more.dart';
import 'package:clinks_mobile/l10n/catalog.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import '../support/home.dart';
import '../support/workspace.dart';

class _FocusedBackend extends TestBackend {
  final WorkspaceAccess _grant = demoGrant(featureFlags: ['spitex_focused']);
  @override
  WorkspaceAccess get access => _grant;
}

void main() {
  test('TenantSummary handles present and missing featureFlags', () {
    final legacy = TenantSummary.fromJson({
      'id': 't1',
      'name': 'Alt',
      'industry': 'spitex',
      'enabledModules': ['spitex'],
    });
    expect(legacy.featureFlags, isEmpty);

    final focused = TenantSummary.fromJson({
      'id': 't2',
      'name': 'Homecare24',
      'industry': 'spitex',
      'enabledModules': ['spitex'],
      'featureFlags': ['spitex_focused'],
    });
    expect(focused.featureFlags, ['spitex_focused']);
  });

  test('spitex_focused limits primary tabs to start, visits, time and more', () {
    final grant = accessFor(featureFlags: ['spitex_focused']);
    expect(grant.spitexFocused, isTrue);
    expect(
      WorkspaceTab.primary(grant),
      [
        WorkspaceTab.start,
        WorkspaceTab.visits,
        WorkspaceTab.time,
        WorkspaceTab.more,
      ],
    );
    expect(WorkspaceTab.contacts.available(grant), isFalse);
    expect(WorkspaceTab.tasks.available(grant), isFalse);
  });

  testWidgets(
    'spitex_focused hides shortcuts, appbar actions and extra more items',
    (tester) async {
      final backend = _FocusedBackend();
      await tester.pumpWidget(
        MobileHome(
          backend: backend,
          repository: DemoRepository(backend),
          tools: testTools,
          authenticated: true,
          translate: (key) => mobileText('de-CH', key),
          onExit: (_) async => fail('Unexpected exit'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byIcon(Icons.add_circle_outline), findsNothing);
      expect(find.byIcon(Icons.notifications_none), findsNothing);
      expect(find.text(mobileText('de-CH', 'ui.mobile.contacts')), findsNothing);
      expect(find.text(mobileText('de-CH', 'ui.mobile.chat')), findsNothing);
      expect(find.text(mobileText('de-CH', 'ui.mobile.time')), findsOneWidget);

      await tester.tap(find.text(mobileText('de-CH', 'ui.mobile.more')));
      await tester.pumpAndSettle();
      expect(find.text(mobileText('de-CH', 'ui.mobile.tasks')), findsNothing);
      expect(find.text(mobileText('de-CH', 'ui.mobile.chat')), findsNothing);
      expect(find.text(mobileText('de-CH', 'ui.mobile.sync')), findsOneWidget);
      expect(find.text(mobileText('de-CH', 'ui.mobile.theme')), findsOneWidget);

      await tester.tap(find.text(mobileText('de-CH', 'ui.mobile.time')));
      await tester.pumpAndSettle();
      expect(find.text(mobileText('de-CH', 'ui.mobile.pause')), findsOneWidget);
      expect(
        find.text(mobileText('de-CH', 'ui.mobile.clock_out')),
        findsOneWidget,
      );
      expect(
        find.text(mobileText('de-CH', 'ui.mobile.location_hint')),
        findsOneWidget,
      );
    },
  );

  test('more omits non-essential panel in spitex_focused mode', () {
    final grant = demoGrant(featureFlags: ['spitex_focused']);
    final widgets = more(
      t: (k) => k,
      grant: grant,
      online: true,
      mode: ThemeMode.system,
      setTheme: (_) {},
      exit: (_) {},
      go: (_) {},
      security: () {},
      lock: () {},
      showChat: () {},
      scan: () {},
      voice: () {},
    );
    expect(widgets, hasLength(1));
  });
}
