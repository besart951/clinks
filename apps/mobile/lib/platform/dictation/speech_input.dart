import 'dart:async';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:record/record.dart';
import 'package:sherpa_onnx/sherpa_onnx.dart' as asr;

import '../../data/dictation/ports.dart';
import 'local_models.dart';

class Microphone implements SpeechInput {
  final _mic = AudioRecorder();
  StreamSubscription<Uint8List>? _subscription;
  final _bytes = BytesBuilder();
  @override
  Future<bool> start() async {
    if (!await _mic.hasPermission()) return false;
    _bytes.clear();
    final stream = await _mic.startStream(
      const RecordConfig(
        encoder: AudioEncoder.pcm16bits,
        numChannels: 1,
        sampleRate: 16000,
      ),
    );
    _subscription = stream.listen((data) {
      if (_bytes.length < 960000) _bytes.add(data);
    });
    return true;
  }

  @override
  Future<void> clear() async {
    await _subscription?.cancel();
    _subscription = null;
    _bytes.clear();
    await _mic.dispose();
  }

  @override
  Future<String> transcribe() async {
    try {
      await _mic.stop();
    } finally {
      await _subscription?.cancel();
      _subscription = null;
    }
    final data = _bytes.takeBytes();
    if (data.length < 6400) return '';
    final dir = await LocalModels.root();
    return Isolate.run(() => decodeSpeech(dir, data));
  }
}

String decodeSpeech(String dir, Uint8List bytes) {
  asr.initBindings();
  final model = asr.OfflineModelConfig(
    debug: false,
    whisper: asr.OfflineWhisperModelConfig(
      encoder: '$dir/base-encoder.int8.onnx',
      decoder: '$dir/base-decoder.int8.onnx',
      language: 'de',
      task: 'transcribe',
    ),
    tokens: '$dir/base-tokens.txt',
    modelType: 'whisper',
    numThreads: 2,
  );
  final rec = asr.OfflineRecognizer(asr.OfflineRecognizerConfig(model: model));
  final stream = rec.createStream();
  try {
    final data = ByteData.sublistView(bytes);
    final samples = Float32List(bytes.length ~/ 2);
    for (var i = 0; i < samples.length; i++) {
      samples[i] = data.getInt16(i * 2, Endian.little) / 32768;
    }
    stream.acceptWaveform(samples: samples, sampleRate: 16000);
    rec.decode(stream);
    return rec.getResult(stream).text.trim();
  } finally {
    stream.free();
    rec.free();
  }
}
