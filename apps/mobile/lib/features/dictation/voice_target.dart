import '../shared/clinical_directory.dart';

enum VoiceAction { task, comment, note }

/// Lock the destination when the user selects it. A permission or role change
/// during transcription must never move clinical text to a comment or task.
class VoiceTarget {
  final VoiceAction action;
  final ClinicalSelection? file;
  const VoiceTarget._(this.action, this.file);

  static VoiceTarget? available(
    ClinicalDirectory source, [
    ClinicalSelection? file,
  ]) {
    if (file == null) {
      return source.grant.can('planner.write')
          ? const VoiceTarget._(VoiceAction.task, null)
          : null;
    }
    if (!file.canDictate(source)) return null;
    if (file.area != null) return VoiceTarget._(VoiceAction.note, file);
    return VoiceTarget._(
      source.grant.canComment ? VoiceAction.comment : VoiceAction.task,
      file,
    );
  }

  bool current(ClinicalDirectory source) {
    final selected = file;
    if (selected != null) {
      final subject = selected.resolve(source);
      if (subject == null ||
          subject.visit?.assignee != selected.appointment?.assignee) {
        return false;
      }
    }
    return available(source, selected)?.action == action;
  }
}
