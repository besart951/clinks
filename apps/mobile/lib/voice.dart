import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'dictation.dart';
import 'mobile_widgets.dart';

class VoicePage extends StatefulWidget {
  final String Function(String) t;
  final String? destination;
  final SpeechService Function() create;
  const VoicePage({
    super.key,
    required this.t,
    this.destination,
    this.create = Dictation.new,
  });
  @override
  State<VoicePage> createState() => _VoiceState();
}

class _VoiceState extends State<VoicePage> with WidgetsBindingObserver {
  final text = TextEditingController();
  late final recorder = widget.create();
  String t(String key) => widget.t(key);
  String? error, proposal;
  bool speech = false, ai = false, busy = false, recording = false;
  Timer? timer;
  int mb = 0;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(load());
  }

  Future<void> load() async {
    final s = await recorder.installed(false),
        a = await recorder.installed(true);
    if (mounted) {
      setState(() {
        speech = s;
        ai = a;
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused && recording) unawaited(toggle());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    timer?.cancel();
    unawaited(recorder.clear());
    text.dispose();
    super.dispose();
  }

  Future<void> work(Future<void> Function() command) async {
    if (busy) return;
    setState(() {
      busy = true;
      mb = 0;
      error = proposal = null;
    });
    try {
      await command();
    } catch (_) {
      error = t('unavailable');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> toggle() => work(() async {
    if (!recording) {
      if (!await recorder.start()) {
        error = t('permission');
        return;
      }
      if (!mounted) return;
      recording = true;
      timer = Timer(const Duration(seconds: 28), toggle);
    } else {
      timer?.cancel();
      recording = false;
      final value = await recorder.transcribe();
      if (mounted) text.text = '${text.text} $value'.trim();
    }
  });
  Widget download(bool correct) => OutlinedButton.icon(
    onPressed: busy || recording
        ? null
        : () => work(() async {
            await recorder.download(correct, (size) {
              if (mounted && size ~/ 1000000 != mb) {
                setState(() => mb = size ~/ 1000000);
              }
            });
            await load();
          }),
    icon: const Icon(Icons.download),
    label: Text(
      '${t(correct ? "correction" : "speech")} · ${correct ? "2.48 GB" : "161 MB"}',
    ),
  );
  @override
  Widget build(BuildContext context) => Scaffold(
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
            if (!speech)
              download(false)
            else
              FilledButton.icon(
                onPressed: busy ? null : toggle,
                icon: Icon(recording ? Icons.stop : Icons.mic),
                label: Text(t(recording ? 'stop' : 'dictate')),
              ),
            if (busy) ...[
              const LinearProgressIndicator(),
              if (mb > 0) Text('$mb MB'),
            ],
            if (error != null) Text(error!, semanticsLabel: error),
            TextField(
              controller: text,
              minLines: 5,
              maxLines: 14,
              enabled: !busy && !recording,
              autocorrect: false,
              enableSuggestions: false,
              onChanged: (_) => setState(() => proposal = null),
              decoration: InputDecoration(labelText: t('text')),
            ),
            if (ai)
              OutlinedButton(
                onPressed: busy || recording || text.text.trim().isEmpty
                    ? null
                    : () => work(() async {
                        final original = text.text;
                        final result = await recorder.correct(original);
                        if (mounted) proposal = result;
                      }),
                child: Text(t('correct')),
              )
            else
              download(true),
            if (proposal != null) ...[
              Text(t('proposal')),
              SelectableText(proposal!),
              if (safeSuggestion(text.text, proposal!))
                OutlinedButton(
                  onPressed: () => setState(() {
                    text.text = proposal!;
                    proposal = null;
                  }),
                  child: Text(t('confirm')),
                )
              else
                Text(t('blocked')),
            ],
            Text(t('review_text')),
            FilledButton(
              onPressed: busy || recording || text.text.trim().isEmpty
                  ? null
                  : () => Navigator.pop(context, text.text.trim()),
              child: Text(t('confirm')),
            ),
            if (ai || speech)
              TextButton(
                onPressed: busy || recording
                    ? null
                    : () => work(() async {
                        await recorder.remove();
                        await load();
                      }),
                child: Text(t('remove')),
              ),
          ],
        ),
      ],
    ),
  );
}
