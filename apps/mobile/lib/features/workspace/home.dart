import 'package:material_ui/material_ui.dart';

import '../../data/workspace/ports.dart';
import '../../data/workspace/session.dart';
import '../shared/mobile_theme.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import '../shared/workspace_exit.dart';
import '../shared/workspace_tab.dart';
import 'device_tools.dart';
import 'lock_screen.dart';
import 'pages.dart';
import 'workspace_model.dart';
import 'workspace_monitor.dart';
import 'workspace_scaffold.dart';

class MobileHome extends StatefulWidget {
  final HomeSession backend;
  final WorkspaceServices repository;
  final DeviceTools tools;
  final bool authenticated;
  final Label translate;
  final Future<WorkspaceExit> Function(bool) onExit;
  const MobileHome({
    super.key,
    required this.backend,
    required this.repository,
    required this.tools,
    this.authenticated = false,
    required this.translate,
    required this.onExit,
  });
  @override
  State<MobileHome> createState() => _HomeState();
}

class _HomeState extends State<MobileHome> with WidgetsBindingObserver {
  late final repo = widget.repository;
  late final vm = WorkspaceModel(repo);
  late final monitor = WorkspaceMonitor(
    widget.backend,
    repo.outbox.flush,
    authenticated: widget.authenticated,
  );
  late final nav = WorkspaceNavigation(t, repo.guard, () => monitor.restricted);
  late final pages = WorkspacePages(
    nav: nav,
    vm: vm,
    services: repo,
    monitor: monitor,
    session: widget.backend,
    tools: widget.tools,
    go: go,
    exit: exit,
    setTheme: (theme) => setState(() => mode = theme),
  );
  String t(String key) =>
      widget.translate(key.contains('.') ? key : 'ui.mobile.$key');
  WorkspaceTab tab = WorkspaceTab.start;
  ThemeMode mode = ThemeMode.system;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    vm.start();
    monitor.start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    monitor.dispose();
    pages.dispose();
    vm.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) monitor.pause();
    if (state == AppLifecycleState.resumed) monitor.resume();
  }

  Future<void> exit(bool logout) async {
    final hint = await monitor.tryExit(() => widget.onExit(logout));
    if (mounted && hint != null && !monitor.restricted) nav.notify(t(hint));
  }

  void go(WorkspaceTab next) {
    if (!mounted || monitor.restricted || !next.available(vm.grant)) return;
    setState(() {
      tab = next;
      pages.contacts.clearQuery();
    });
  }

  Widget area() => WorkspaceScaffold(
    grant: vm.grant,
    tab: tab,
    online: repo.connected,
    unread: vm.notices.where((r) => !r.read).length,
    t: t,
    go: go,
    quick: pages.actions.quick,
    changeTenant: () => exit(false),
    child: vm.failed
        ? Center(child: Text(t('ui.ws.state.error_title')))
        : vm.loading
        ? const Center(child: CircularProgressIndicator())
        : RefreshIndicator(
            onRefresh: monitor.check,
            child: ListView(
              key: ValueKey(tab),
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
              children: [
                if (!repo.hasSynced) const LinearProgressIndicator(),
                if (vm.pending.any((r) => r.failure != null))
                  item(
                    Icons.warning_amber,
                    t('conflict'),
                    () => go(WorkspaceTab.sync),
                  ),
                if (tab != WorkspaceTab.start) title(t(tab.name), size: 22),
                ...pages.build(tab, mode),
              ],
            ),
          ),
  );

  @override
  Widget build(BuildContext context) => Listener(
    onPointerDown: (_) => monitor.activity(),
    child: ListenableBuilder(
      listenable: monitor,
      builder: (context, _) => MaterialApp(
        debugShowCheckedModeBanner: false,
        localizationsDelegates: GlobalMaterialLocalizations.delegates,
        supportedLocales: const [Locale('de', 'CH'), Locale('en', 'US')],
        locale: widget.backend.locale == 'de-CH'
            ? const Locale('de', 'CH')
            : const Locale('en', 'US'),
        navigatorKey: nav.navigator,
        scaffoldMessengerKey: nav.messenger,
        theme: mobileTheme(Brightness.light),
        darkTheme: mobileTheme(Brightness.dark),
        themeMode: mode,
        builder: (ctx, child) => Stack(
          fit: StackFit.expand,
          children: [
            ExcludeFocus(
              excluding: monitor.restricted,
              child: Offstage(offstage: monitor.restricted, child: child),
            ),
            if (monitor.restricted)
              LockScreen(monitor: monitor, t: t, logout: () => exit(true)),
          ],
        ),
        home: ListenableBuilder(
          listenable: Listenable.merge([vm, pages.filter, pages.contacts]),
          builder: (ctx, _) => StreamBuilder(
            stream: repo.statusStream,
            builder: (ctx, _) =>
                monitor.restricted ? const SizedBox.shrink() : area(),
          ),
        ),
      ),
    ),
  );
}
