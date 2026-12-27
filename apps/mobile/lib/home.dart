import 'dart:async';
import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'access.dart';
import 'backend.dart';
import 'data/device_lock.dart';
import 'domain/work_time.dart';
import 'workspace.dart';
import 'limits.g.dart';
import 'strings.g.dart';
import 'scan.dart';
import 'voice.dart';
import 'device.dart';
import 'data/care_repository.dart';
import 'data/chat_repository.dart';
import 'features/chat_model.dart';
part 'daily.dart';
part 'chat.dart';
part 'care.dart';
part 'organize.dart';

typedef Label = String Function(String);
const blue = Color(0xff1d61e5),
    navy = Color(0xff122743),
    mint = Color(0xff138768);
ThemeData mobileTheme(Brightness b) {
  final dark = b == Brightness.dark;
  final colors = ColorScheme.fromSeed(seedColor: blue, brightness: b).copyWith(
    primary: dark ? const Color(0xff9fc4ff) : blue,
    surface: dark ? const Color(0xff172436) : Colors.white,
  );
  return ThemeData(
    useMaterial3: true,
    brightness: b,
    colorScheme: colors,
    scaffoldBackgroundColor: dark
        ? const Color(0xff0d1827)
        : const Color(0xfff2f5fa),
    appBarTheme: AppBarTheme(
      backgroundColor: colors.surface,
      scrolledUnderElevation: 0,
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: colors.surface,
      indicatorColor: colors.primary.withValues(alpha: 0.12),
      height: 71,
    ),
    inputDecorationTheme: const InputDecorationTheme(
      border: OutlineInputBorder(),
    ),
  );
}

class MobileHome extends StatefulWidget {
  final MobileBackend backend;
  final WorkspaceRepository? repository;
  final bool authenticated;
  final Label translate;
  final Future<void> Function(bool) onExit;
  const MobileHome({
    super.key,
    required this.backend,
    this.repository,
    this.authenticated = false,
    required this.translate,
    required this.onExit,
  });
  @override
  State<MobileHome> createState() => _HomeState();
}

class _HomeState extends State<MobileHome> with WidgetsBindingObserver {
  late final repo = widget.repository ?? WorkspaceRepository(widget.backend);
  late final vm = WorkspaceModel(repo);
  final navigator = GlobalKey<NavigatorState>();
  final messenger = GlobalKey<ScaffoldMessengerState>();
  String t(String key) =>
      widget.translate(key.contains('.') ? key : 'ui.mobile.$key');
  String tab = 'start', filter = 'all', role = 'all', query = '';
  DateTime date = DateTime.now(), last = DateTime.now();
  DateTime? background;
  bool pendingLogin = false;
  String? unlockHint;
  bool week = false, locked = false, checking = false, unlocking = false;
  ThemeMode mode = ThemeMode.system;
  Timer? timer;
  bool get expired => widget.backend.access?.valid(DateTime.now()) != true;
  bool get online => repo.connected;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    locked = widget.backend.offline && !widget.authenticated;
    vm.start();
    unawaited(checkLogin());
    if (!widget.backend.offline) unawaited(widget.backend.loadPush());
    unawaited(repo.outbox.flush());
    timer = Timer.periodic(const Duration(seconds: 1), (tick) {
      if (!mounted) return;
      if (!locked &&
          (expired ||
              DateTime.now().difference(last) >= const Duration(minutes: 5))) {
        lock();
      }
      if (!locked && tick.tick % 12 == 0) unawaited(checkLogin());
      if (tick.tick % 60 == 0) unawaited(check());
      if (tick.tick % 15 == 0) unawaited(repo.outbox.flush());
      if (tick.tick % 30 == 0) setState(() {});
    });
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    vm.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) background = DateTime.now();
    if (state == AppLifecycleState.resumed) {
      if (!unlocking &&
          (expired ||
              background != null &&
                  DateTime.now().difference(background!) >=
                      const Duration(minutes: 1))) {
        lock();
      }
      background = null;
      unawaited(check());
    }
  }

  Future<void> checkLogin() async {
    if (widget.backend.offline) return;
    try {
      final data = await widget.backend.phoneStatus();
      final next = (data['requests'] as List).isNotEmpty;
      if (mounted && next != pendingLogin) setState(() => pendingLogin = next);
    } catch (_) {
      /* Requests can also be opened manually. */
    }
  }

  Future<void> check() async {
    if (checking) return;
    checking = true;
    try {
      await widget.backend.validateAccess();
    } catch (_) {
      /* The encrypted cache has a fixed offline deadline. */
    } finally {
      checking = false;
      if (mounted) setState(() {});
    }
  }

  void lock() {
    if (mounted) setState(() => locked = true);
  }

  Future<void> unlock() async {
    if (unlocking) return;
    unlocking = true;
    try {
      if (expired) await check();
      if (expired) return;
      final result = await widget.backend.deviceLock.unlock(t('unlock'));
      if (!mounted || expired) return;
      setState(() {
        unlockHint = result.messageKey;
        if (result == DeviceUnlock.confirmed) {
          locked = false;
          last = DateTime.now();
        }
      });
    } finally {
      unlocking = false;
    }
  }

  void notify(String text) {
    messenger.currentState
      ?..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  Future<bool> run(Future<void> Function() action) async {
    try {
      repo.guard();
      await action();
      return true;
    } on ApiFailure catch (e) {
      notify(e.message);
    } catch (_) {
      notify(t('ui.ws.state.error_title'));
    }
    return false;
  }

  Future<void> exit(bool logout) async {
    if (await widget.backend.hasPending()) {
      notify(t('signout_pending'));
      return;
    }
    if (!mounted) return;
    await widget.onExit(logout);
  }

  void redraw(VoidCallback action) => setState(action);
  void go(String name) => setState(() {
    tab = name;
    query = '';
  });
  Future<T?> page<T>(Widget child) =>
      navigator.currentState!.push<T>(MaterialPageRoute(builder: (_) => child));
  Future<T?> sheet<T>(Widget Function(BuildContext) build) =>
      showModalBottomSheet<T>(
        context: navigator.currentContext!,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (ctx) => SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(
            20,
            0,
            20,
            MediaQuery.viewInsetsOf(ctx).bottom + 28,
          ),
          child: build(ctx),
        ),
      );
  Widget panel(List<Widget> children, {Color? color}) => Container(
    width: double.infinity,
    margin: const EdgeInsets.only(bottom: 12),
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: color ?? Theme.of(navigator.currentContext!).colorScheme.surface,
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: Colors.blueGrey.withValues(alpha: .12)),
    ),
    child: Material(
      type: MaterialType.transparency,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: children,
      ),
    ),
  );
  Widget title(String text, {double size = 18}) => Padding(
    padding: const EdgeInsets.only(bottom: 9, top: 5),
    child: Text(
      text,
      style: TextStyle(
        fontSize: size,
        fontWeight: FontWeight.w700,
        letterSpacing: -.35,
      ),
    ),
  );
  Widget item(
    IconData icon,
    String name,
    VoidCallback? action, {
    String? detail,
    Widget? end,
  }) => ListTile(
    contentPadding: EdgeInsets.zero,
    leading: Icon(
      icon,
      color: Theme.of(navigator.currentContext!).colorScheme.primary,
    ),
    title: Text(name),
    subtitle: detail == null ? null : Text(detail),
    onTap: action,
    trailing: end ?? (action != null ? const Icon(Icons.chevron_right) : null),
  );
  Widget chips(
    List<String> values,
    String value,
    ValueChanged<String> select,
  ) => Wrap(
    spacing: 7,
    children: [
      for (final v in values)
        ChoiceChip(
          showCheckmark: false,
          label: Text(t(v)),
          selected: value == v,
          onSelected: (_) => select(v),
        ),
    ],
  );
  Widget area(BuildContext ctx) {
    final tabs = <String, IconData>{
      'start': Icons.home_outlined,
      if (vm.hasCalendar)
        vm.care ? 'visits' : 'appointments': Icons.calendar_month_outlined,
      if (vm.can('time.track')) 'time': Icons.schedule,
      if (vm.can('contacts.read') || vm.care) 'contacts': Icons.people_outline,
      'more': Icons.grid_view_rounded,
    };
    final active = tabs.keys.toList().indexOf(tab);
    final restricted = locked || expired;
    if (restricted) {
      return Scaffold(
        body: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.lock_outline, size: 48),
                if (expired)
                  Text(t('expired'))
                else if (unlockHint case final key?)
                  Semantics(
                    liveRegion: true,
                    child: Text(t(key), textAlign: TextAlign.center),
                  ),
                FilledButton(onPressed: unlock, child: Text(t('unlock'))),
                TextButton(
                  onPressed: () => exit(true),
                  child: Text(t('ui.sign_out')),
                ),
              ],
            ),
          ),
        ),
      );
    }
    return PopScope(
      canPop: tab == 'start',
      onPopInvokedWithResult: (ok, _) {
        if (!ok) go('start');
      },
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: false,
          leadingWidth: 46,
          leading: active < 0
              ? BackButton(onPressed: () => go('start'))
              : const Padding(
                  padding: EdgeInsets.only(left: 12),
                  child: CircleAvatar(
                    backgroundColor: blue,
                    child: Icon(Icons.link_rounded, color: Colors.white),
                  ),
                ),
          titleSpacing: 10,
          title: InkWell(
            onTap: () => exit(false),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  vm.grant.tenant.name,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Row(
                  children: [
                    Icon(
                      Icons.circle,
                      size: 8,
                      color: online ? mint : Colors.orange.shade800,
                    ),
                    const SizedBox(width: 5),
                    Text(
                      t(online ? "online" : "cached"),
                      style: TextStyle(
                        color: online ? mint : Colors.orange.shade800,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          actions: [
            IconButton(
              tooltip: t('new'),
              icon: const Icon(Icons.add_circle_outline),
              onPressed: quick,
            ),
            IconButton(
              tooltip: t('messages'),
              onPressed: () => go('messages'),
              icon: Badge(
                isLabelVisible: vm
                    .rows('notifications')
                    .any((r) => r['is_read'] == 0),
                child: const Icon(Icons.notifications_none),
              ),
            ),
          ],
        ),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 780),
              child: vm.failed
                  ? Center(child: Text(t('ui.ws.state.error_title')))
                  : vm.loading
                  ? const Center(child: CircularProgressIndicator())
                  : RefreshIndicator(
                      onRefresh: check,
                      child: ListView(
                        key: ValueKey(tab),
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
                        children: [
                          if (!repo.hasSynced && !vm.failed)
                            const LinearProgressIndicator(),
                          if (vm
                              .rows('pending_actions')
                              .any((r) => r['failure'] != null))
                            item(
                              Icons.warning_amber,
                              t('conflict'),
                              () => go('sync'),
                            ),
                          if (tab != 'start') title(t(tab), size: 25),
                          ...switch (tab) {
                            'start' => dashboard(),
                            'visits' || 'appointments' => visits(),
                            'contacts' => directory(),
                            'time' => timePage(),
                            'tasks' => tasks(),
                            'messages' => messages(),
                            'sync' => syncPage(),
                            _ => more(),
                          },
                        ],
                      ),
                    ),
            ),
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: active < 0 ? tabs.length - 1 : active,
          onDestinationSelected: (i) => go(tabs.keys.elementAt(i)),
          destinations: [
            for (final entry in tabs.entries)
              NavigationDestination(
                icon: Icon(entry.value),
                label: t(entry.key),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Listener(
    onPointerDown: (_) => last = DateTime.now(),
    child: MaterialApp(
      debugShowCheckedModeBanner: false,
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      supportedLocales: const [Locale('de', 'CH'), Locale('en', 'US')],
      locale: widget.backend.locale == 'de-CH'
          ? const Locale('de', 'CH')
          : const Locale('en', 'US'),
      navigatorKey: navigator,
      scaffoldMessengerKey: messenger,
      theme: mobileTheme(Brightness.light),
      darkTheme: mobileTheme(Brightness.dark),
      themeMode: mode,
      builder: (ctx, child) => Stack(
        children: [
          ExcludeSemantics(
            excluding: locked || expired,
            child: IgnorePointer(ignoring: locked || expired, child: child!),
          ),
          if (locked || expired) Positioned.fill(child: area(ctx)),
        ],
      ),
      home: ListenableBuilder(
        listenable: vm,
        builder: (ctx, _) => StreamBuilder(
          stream: repo.statusStream,
          builder: (ctx, _) => area(ctx),
        ),
      ),
    ),
  );
}
