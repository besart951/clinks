import 'package:material_ui/material_ui.dart';

import '../../domain/agenda/agenda.dart';
import '../../domain/contacts/directory.dart';
import '../shared/mobile_widgets.dart';

const _compactField = InputDecoration(
  isDense: false,
  contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
);

class ChatRecipient extends StatelessWidget {
  final Directory directory;
  final Visit? visit;
  final String? recipient;
  final bool compact;
  final Label t;
  final ValueChanged<String?>? onSelect;
  const ChatRecipient({
    super.key,
    required this.directory,
    required this.visit,
    required this.recipient,
    required this.compact,
    required this.t,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    Widget selected(String name) => Tooltip(
      message: name,
      child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
    );

    final visit = this.visit;
    if (visit != null) {
      final name = directory.name(visit.party);
      return compact ? selected(name) : Text(name);
    }
    final recipients = {
      '': t('team'),
      for (final u in directory.colleagues) u.id: u.name,
    };
    return DropdownButtonFormField<String>(
      initialValue: recipient ?? '',
      decoration: compact ? _compactField : const InputDecoration(),
      isExpanded: true,
      itemHeight: null,
      selectedItemBuilder: (_) => recipients.values.map(selected).toList(),
      items: [
        for (final entry in recipients.entries)
          DropdownMenuItem(value: entry.key, child: Text(entry.value)),
      ],
      onChanged: onSelect == null
          ? null
          : (value) => onSelect!(value == '' ? null : value),
    );
  }
}

class ChatComposer extends StatelessWidget {
  final TextEditingController input;
  final bool busy, compact;
  final Widget? recipient;
  final Label t;
  final VoidCallback send, dictate;
  const ChatComposer({
    super.key,
    required this.input,
    required this.busy,
    required this.compact,
    required this.recipient,
    required this.t,
    required this.send,
    required this.dictate,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (recipient case final selected?) ...[
          const BackButton(),
          Expanded(child: selected),
        ],
        IconButton(
          onPressed: busy ? null : dictate,
          tooltip: t('dictate'),
          icon: const Icon(Icons.mic_none),
        ),
        Expanded(
          child: TextField(
            enabled: !busy,
            controller: input,
            style: recipient != null ? const TextStyle(height: 1.2) : null,
            minLines: 1,
            maxLines: compact ? 2 : 4,
            maxLength: 4000,
            decoration: recipient != null
                ? _compactField.copyWith(
                    hintText: t('message'),
                    counterText: '',
                  )
                : InputDecoration(hintText: t('message'), isDense: compact),
          ),
        ),
        IconButton(
          tooltip: t('send'),
          icon: const Icon(Icons.send),
          onPressed: busy ? null : send,
        ),
      ],
    );
  }
}
