import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../data/dictation/ports.dart';
import '../../domain/dictation/suggestions.dart';

class VoiceModel extends ChangeNotifier {
  final VoiceTools _tools;
  VoiceModel(this._tools);

  Timer? _timer;
  bool _disposed = false, _paused = false;
  bool _busy = false, _recording = false;
  bool _speech = false, _ai = false;
  String _text = '';
  String? _error, _proposal;
  int _mb = 0;

  String get text => _text;
  String? get error => _error;
  String? get proposal => _proposal;
  bool get busy => _busy;
  bool get recording => _recording;
  bool get speech => _speech;
  bool get ai => _ai;
  int get mb => _mb;
  bool get editable => !_disposed && !_busy && !_recording;
  bool get canSave => editable && text.trim().isNotEmpty;
  bool get canApply =>
      canSave && _proposal != null && safeSuggestion(_text, _proposal!);

  void edit(String value) {
    if (!editable) return;
    _text = value;
    _proposal = null;
    notifyListeners();
  }

  void apply() {
    if (canApply) edit(_proposal!);
  }

  Future<void> _status() async {
    _speech = await _tools.models.installed(LanguageModel.speech);
    _ai = await _tools.models.installed(LanguageModel.correction);
  }

  Future<void> load() => _run(_status);

  Future<void> download(LanguageModel model) => _run(() async {
    await _tools.models.download(model, (size) {
      final amount = size ~/ 1000000;
      if (!_disposed && amount != _mb) {
        _mb = amount;
        notifyListeners();
      }
    });
    if (!_disposed) await _status();
  });

  Future<void> remove() => _run(() async {
    await _tools.models.remove();
    if (!_disposed) await _status();
  });

  Future<String?> confirm(Future<bool> Function(String)? save) async {
    if (!canSave) return null;
    final draft = text.trim();
    if (save == null) return draft;
    var accepted = false;
    await _run(() async {
      accepted = await save(draft);
    });
    return !_disposed && accepted ? draft : null;
  }

  Future<void> correct() async {
    if (!canSave || !ai) return;
    await _run(() async {
      _proposal = await _tools.correct(_text);
    });
  }

  void pause() {
    _paused = true;
    if (recording) unawaited(toggle());
  }

  Future<void> toggle() async {
    if (_disposed || _busy || !speech) return;
    _paused = false;
    await _run(() async {
      if (!_recording) {
        if (!await _tools.input.start()) {
          _error = 'permission';
          return;
        }
        if (_disposed) return;
        _recording = true;
        if (!_paused) {
          _timer = Timer(const Duration(seconds: 28), toggle);
          return;
        }
      }
      _timer?.cancel();
      _recording = false;
      final value = await _tools.input.transcribe();
      _text = '$_text $value'.trim();
    }, allowRecording: true);
  }

  Future<void> _run(
    Future<void> Function() command, {
    bool allowRecording = false,
  }) async {
    if (_disposed || _busy || _recording && !allowRecording) return;
    _busy = true;
    _mb = 0;
    _error = _proposal = null;
    notifyListeners();
    try {
      await command();
    } catch (_) {
      _error = 'unavailable';
    } finally {
      _busy = false;
      if (!_disposed) {
        notifyListeners();
      } else {
        await _tools.input.clear();
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _timer?.cancel();
    if (!_busy) unawaited(_tools.input.clear());
    super.dispose();
  }
}
