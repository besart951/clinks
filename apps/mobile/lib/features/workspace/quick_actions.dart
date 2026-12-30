import 'package:material_ui/material_ui.dart';

import '../../domain/agenda/agenda.dart';
import '../shared/clinical_directory.dart';
import '../shared/date_labels.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import 'workspace_model.dart';

class QuickActions {
  final WorkspaceNavigation nav;
  final WorkspaceModel vm;
  final Future<void> Function() newTask, scan, voice;
  final Future<void> Function(String, Visit, String) vitals;
  final Future<void> Function(Visit) handoff;
  QuickActions({
    required this.nav,
    required this.vm,
    required this.newTask,
    required this.scan,
    required this.voice,
    required this.vitals,
    required this.handoff,
  });
  Label get t => nav.t;

  Future<void> quick() async {
    final visits = vm.agenda
        .on(vm.now())
        .where((v) => v.kind == 'spitex' && v.party != null)
        .toList();
    final measurements = visits.where(vm.clinicalAccess.canRecord).toList();
    final action = await nav.sheet<String>(
      (ctx) => Column(
        children: [
          for (final (key, icon) in [
            if (measurements.isNotEmpty)
              ('vitals', Icons.monitor_heart_outlined),
            if (vm.grant.canRecord) ('voice', Icons.mic_none),
            if (vm.grant.canScan) ('scanner', Icons.qr_code_scanner),
            if (vm.grant.can('planner.write')) ('task', Icons.add_task),
            if (vm.grant.hasCare) ('handoff', Icons.switch_account_outlined),
          ])
            item(icon, t(key), () => Navigator.pop(ctx, key)),
        ],
      ),
    );
    if (!nav.mounted || action == null) return;
    switch (action) {
      case 'task':
        await newTask();
      case 'scanner':
        await scan();
      case 'voice':
        await voice();
      case 'vitals' || 'handoff':
        final selected = await nav.sheet<Visit>(
          (ctx) => Column(
            children: [
              title(t('visits')),
              for (final v in action == 'vitals' ? measurements : visits)
                item(
                  Icons.person_outline,
                  vm.directory.name(v.party),
                  () => Navigator.pop(ctx, v),
                  detail: clock(v.start),
                ),
            ],
          ),
        );
        if (selected != null && nav.mounted) {
          final current = vm.agenda.byId(selected.id);
          if (current == null ||
              current.party != selected.party ||
              current.kind != 'spitex' ||
              (action == 'vitals' && !vm.clinicalAccess.canRecord(current))) {
            nav.notify(t('access'));
            return;
          }
          if (action == 'vitals') {
            await vitals(
              selected.party!,
              current,
              vm.directory.name(selected.party),
            );
          } else {
            await handoff(current);
          }
        }
    }
  }
}
