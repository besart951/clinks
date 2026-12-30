import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../data/dictation/ports.dart';
import '../shared/mobile_widgets.dart';
import 'voice_model.dart';

class VoicePage extends StatefulWidget {
  final String Function(String) t;
  final String? destination;
  final Future<bool> Function(String text)? confirm;
  final VoiceTools Function() create;
  const VoicePage({
    super.key,
    required this.t,
    this.destination,
    this.confirm,
    required this.create,
  });
  @override
  State<VoicePage> createState() => _VoiceState();
}

class _VoiceState extends State<VoicePage> with WidgetsBindingObserver {
  final text = TextEditingController();
  late final model = VoiceModel(widget.create());
  String t(String key) => widget.t(key);

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    model.addListener(_refresh);
    unawaited(model.load());
  }

  void _refresh() {
    if (model.text != text.text) {
      text.value = TextEditingValue(
        text: model.text,
        selection: TextSelection.collapsed(offset: model.text.length),
      );
    }
    setState(() {});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) model.pause();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    model.dispose();
    text.dispose();
    super.dispose();
  }

  Future<void> _confirm() async {
    final result = await model.confirm(widget.confirm);
    if (result != null &&
        mounted &&
        ModalRoute.of(context)?.isCurrent == true) {
      Navigator.pop(context, result);
    }
  }

  Widget download(bool correct) => OutlinedButton.icon(
    onPressed: model.editable
        ? () => model.download(
            correct ? LanguageModel.correction : LanguageModel.speech,
          )
        : null,
    icon: const Icon(Icons.download),
    label: Text(
      '${t(correct ? "correction" : "speech")} · ${correct ? "2.48 GB" : "161 MB"}',
    ),
  );
  @override
  Widget build(BuildContext context) {
    final proposal = model.proposal;
    return Scaffold(
      appBar: AppBar(title: Text(t('voice'))),
      body: MobileList(
        children: [
          MobilePanel(
            spacing: 12,
            children: [
              if (widget.destination != null)
                Text(
                  widget.destination!,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              Text(t('local')),
              if (!model.speech)
                download(false)
              else
                FilledButton.icon(
                  onPressed: model.busy ? null : model.toggle,
                  icon: Icon(model.recording ? Icons.stop : Icons.mic),
                  label: Text(t(model.recording ? 'stop' : 'dictate')),
                ),
              if (model.busy) ...[
                const LinearProgressIndicator(),
                if (model.mb > 0) Text('${model.mb} MB'),
              ],
              if (model.error case final key?)
                Text(t(key), semanticsLabel: t(key)),
              TextField(
                controller: text,
                minLines: 5,
                maxLines: 14,
                enabled: model.editable,
                autocorrect: false,
                enableSuggestions: false,
                onChanged: model.edit,
                decoration: InputDecoration(labelText: t('text')),
              ),
              if (model.ai)
                OutlinedButton(
                  onPressed: model.canSave ? model.correct : null,
                  child: Text(t('correct')),
                )
              else
                download(true),
              if (proposal != null) ...[
                Text(t('proposal')),
                SelectableText(proposal),
                if (model.canApply)
                  OutlinedButton(
                    onPressed: model.apply,
                    child: Text(t('confirm')),
                  )
                else
                  Text(t('blocked')),
              ],
              Text(t('review_text')),
              FilledButton(
                onPressed: model.canSave ? _confirm : null,
                child: Text(t('confirm')),
              ),
              if (model.ai || model.speech)
                TextButton(
                  onPressed: model.editable ? model.remove : null,
                  child: Text(t('remove')),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
