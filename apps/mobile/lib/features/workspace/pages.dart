import 'package:material_ui/material_ui.dart';

import '../../data/workspace/ports.dart';
import '../../data/workspace/session.dart';
import '../../domain/agenda/agenda.dart';
import '../agenda/agenda_filter.dart';
import '../agenda/agenda_view.dart';
import '../capture/scan_page.dart';
import '../care/care_file.dart';
import '../chat/chat_page.dart';
import '../contacts/contacts.dart';
import '../dashboard/dashboard.dart';
import '../dashboard/dashboard_model.dart';
import '../dictation/dictate.dart';
import '../dictation/voice_page.dart';
import '../notifications/messages.dart';
import '../security/device_page.dart';
import '../shared/navigation.dart';
import '../shared/workspace_tab.dart';
import '../sync/sync_view.dart';
import '../tasks/tasks.dart';
import '../time/time_view.dart';
import 'device_tools.dart';
import 'more.dart';
import 'quick_actions.dart';
import 'workspace_model.dart';
import 'workspace_monitor.dart';

/// Composition of feature entry points for a single workspace. Feature views
/// never construct each other's repositories or reach into the shell's state.
class WorkspacePages {
  final WorkspaceNavigation nav;
  final WorkspaceModel vm;
  final WorkspaceServices services;
  final HomeSession session;
  final WorkspaceMonitor monitor;
  final DeviceTools tools;
  final ValueChanged<WorkspaceTab> go;
  final ValueChanged<bool> exit;
  final ValueChanged<ThemeMode> setTheme;
  WorkspacePages({
    required this.nav,
    required this.vm,
    required this.services,
    required this.session,
    required this.monitor,
    required this.tools,
    required this.go,
    required this.exit,
    required this.setTheme,
  });

  final contacts = ContactSearch();
  late final filter = AgendaFilter(vm.now);
  void dispose() {
    contacts.dispose();
    filter.dispose();
  }

  Future<void> chat([Visit? visit]) async {
    await nav.page<void>(
      ChatPage(
        repo: services.chat,
        dictate: () =>
            nav.page<String>(VoicePage(t: nav.t, create: tools.voice)),
        directory: vm.directory,
        t: nav.t,
        visit: visit,
      ),
    );
  }

  Future<void> scan() async {
    await nav.page<void>(
      ScanPage(
        capture: services.capture,
        scanner: tools.scanner,
        scanCode: () => nav.page<String>(tools.camera(nav.t('qr'))),
        can: vm.grant.can,
        t: nav.t,
      ),
    );
  }

  Future<void> security() async {
    await nav.page<void>(
      DevicePage(
        backend: session,
        scanCode: () => nav.page<String>(tools.camera(nav.t('pair'))),
        t: nav.t,
      ),
    );
    if (nav.mounted) await monitor.checkLogin();
  }

  TaskView get tasks => TaskView(nav, vm.grant, vm.directory, services.tasks);
  TimeView get time =>
      TimeView(nav, vm.time, services.time, tools.location, tools.links, vm.now);
  AgendaView get agenda =>
      AgendaView(nav, vm.directory, tools.links, file.openFile);
  late final messages = Messages(nav, session.locale, services.markRead);
  late final sync = SyncView(nav, services, services.outbox, monitor.check);
  late final dictation = Dictate(
    create: tools.voice,
    nav: nav,
    vm: vm,
    audit: services.outbox.accessFile,
    comment: services.comment,
    note: services.care.note,
    newTask: ({String text = '', String? party}) =>
        tasks.newTask(text: text, party: party),
  );
  late final file = CareFile(
    nav: nav,
    vm: vm,
    care: services.care,
    links: tools.links,
    audit: services.outbox.accessFile,
    claim: (visit) => services.visits.claim(visit),
    complete: (visit) => services.visits.complete(visit),
    handoff: chat,
    dictate: (selection) => dictation.voice(file: selection),
  );
  late final actions = QuickActions(
    nav: nav,
    vm: vm,
    newTask: () => tasks.newTask(),
    scan: scan,
    voice: dictation.voice,
    vitals: file.forms.vitals,
    handoff: chat,
  );

  List<Widget> build(WorkspaceTab tab, ThemeMode mode) => switch (tab) {
    WorkspaceTab.start => Dashboard(
      nav: nav,
      vm: DashboardModel(
        grant: vm.grant,
        now: vm.now(),
        agenda: vm.agenda,
        time: vm.time,
        tasks: vm.tasks,
        notices: vm.notices,
      ),
      go: go,
      unassigned: filter.showUnassigned,
      showChat: chat,
      scan: scan,
      voice: dictation.voice,
      security: security,
      clockPanel: () => time.clockPanel(),
      visit: (row) => agenda.visit(row, featured: true),
      notice: messages.notice,
      taskRow: (row) => tasks.taskRow(row),
      pendingLogin: monitor.pendingLogin,
    ).dashboard(),
    WorkspaceTab.visits ||
    WorkspaceTab.appointments => agenda.visits(vm.agenda, filter),
    WorkspaceTab.contacts => contacts.build(
      vm.directory,
      nav.t,
      services.hasSynced,
      file.openFile,
    ),
    WorkspaceTab.time => time.timePage(
      canScanReceipt:
          !vm.grant.spitexFocused &&
          vm.grant.can('finance.write') &&
          vm.grant.can('documents.write'),
      scan: scan,
    ),
    WorkspaceTab.tasks => tasks.tasks(vm.tasks),
    WorkspaceTab.messages => messages.messages(vm.notices),
    WorkspaceTab.sync => sync.syncPage(vm.pending),
    WorkspaceTab.more => more(
      t: nav.t,
      grant: vm.grant,
      online: services.connected,
      mode: mode,
      setTheme: setTheme,
      exit: exit,
      go: go,
      security: security,
      lock: monitor.lock,
      showChat: chat,
      scan: scan,
      voice: dictation.voice,
    ),
  };
}
