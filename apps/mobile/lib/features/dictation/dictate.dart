import 'package:material_ui/material_ui.dart';

import '../../data/dictation/ports.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/care/clinical_access.dart';
import '../shared/clinical_directory.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import 'voice_page.dart';
import 'voice_target.dart';

class Dictate {
  final VoiceTools Function() create;
  final WorkspaceNavigation nav;
  final ClinicalDirectory vm;
  final Future<void> Function(String, String) audit;
  final Future<void> Function(String, String, {Visit? visit}) comment;
  final Future<void> Function(ClinicalArea, String, String?, String) note;
  final Future<void> Function({String text, String? party}) newTask;
  Dictate({
    required this.nav,
    required this.create,
    required this.vm,
    required this.audit,
    required this.comment,
    required this.note,
    required this.newTask,
  });
  Label get t => nav.t;

  Future<VoiceTarget?> _choose() => nav.sheet<VoiceTarget>(
    (ctx) => Column(
      children: [
        title(t('choose')),
        if (VoiceTarget.available(vm) case final task?)
          item(Icons.add_task, t('task'), () => Navigator.pop(ctx, task)),
        for (final person in vm.directory.listed)
          if (VoiceTarget.available(vm, ClinicalSelection(vm, person.id, null))
              case final target?)
            item(
              Icons.person_outline,
              person.name,
              () => Navigator.pop(ctx, target),
            ),
      ],
    ),
  );

  Future<bool> _confirm(VoiceTarget target, String text) => nav.run(() async {
    if (!target.current(vm)) throw VisitUnavailable();
    final file = target.file;
    switch ((target.action, file?.party, file?.area)) {
      case (VoiceAction.task, _, null):
        return;
      case (VoiceAction.comment, final party?, null):
        await comment(party, text, visit: file?.appointment);
      case (VoiceAction.note, final party?, final area?):
        await note(area, party, file?.appointment?.id, text);
      default:
        throw VisitUnavailable();
    }
  });

  Future<void> voice({ClinicalSelection? file}) async {
    final target = file == null
        ? await _choose()
        : VoiceTarget.available(vm, file);
    if (target == null || !nav.mounted) return;
    if (!target.current(vm)) return nav.notify(t('access'));
    final party = target.file?.party;
    final area = target.file?.area;
    // Entering from an already open file has logged access.
    if (file == null &&
        party != null &&
        area != null &&
        !await nav.run(() => audit(party, area.auditKind))) {
      return;
    }
    if (!nav.mounted) return;
    if (!target.current(vm)) return nav.notify(t('access'));
    final text = await nav.page<String>(
      VoicePage(
        create: create,
        t: t,
        destination: party == null ? t('task') : vm.directory.name(party),
        confirm: (text) => _confirm(target, text),
      ),
    );
    if (text != null &&
        target.action == VoiceAction.task &&
        nav.mounted &&
        target.current(vm)) {
      await newTask(text: text, party: party);
    }
  }
}
