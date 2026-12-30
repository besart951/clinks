import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:path_provider/path_provider.dart';

import '../../data/dictation/ports.dart';

// Downloads are opt-in, pinned to a specific revision and digest. Audio and
// text never enter the downloader. Only fully verified files become visible.
class LocalModels implements LanguageModels {
  const LocalModels();
  static const whisper = {
    'base-encoder.int8.onnx':
        '0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11',
    'base-decoder.int8.onnx':
        '9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d',
    'base-tokens.txt':
        'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126',
  };
  static const gemma = {
    'gemma-4-E2B-it.litertlm':
        '3bbd6af6e175fec302cf1a0ebbbf13a0dd15a446215e20abec980042d9f27415',
  };
  static Future<String> root() async =>
      '${(await getApplicationSupportDirectory()).path}/language-v1';
  @override
  Future<bool> installed(LanguageModel model) async {
    final correct = model == LanguageModel.correction;
    final dir = await root();
    for (final name in (correct ? gemma : whisper).keys) {
      if (!await File('$dir/$name').exists()) return false;
    }
    return true;
  }

  @override
  Future<void> remove() async {
    final dir = await root();
    for (final name in [...gemma.keys, ...whisper.keys]) {
      final f = File('$dir/$name');
      if (await f.exists()) await f.delete();
    }
  }

  @override
  Future<void> download(
    LanguageModel model,
    void Function(int) progress,
  ) async {
    final dir = await root();
    final correct = model == LanguageModel.correction;
    final source = correct
        ? 'litert-community/gemma-4-E2B-it-litert-lm/resolve/ee5aff3ceb300961612fa38b314dd4ff8dfabea0'
        : 'csukuangfj/sherpa-onnx-whisper-base/resolve/bb53ee204431c90d314c1cc08d28d23e5b7927cc';
    await Directory(dir).create(recursive: true);
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 20);
    var size = 0;
    try {
      for (final e in (correct ? gemma : whisper).entries) {
        final file = File('$dir/${e.key}');
        if (await file.exists()) continue;
        final tmp = File('${file.path}.part');
        try {
          final response = await (await client.getUrl(
            Uri.https('huggingface.co', '/$source/${e.key}'),
          )).close();
          if (response.statusCode != 200 ||
              response.redirects.any((r) => r.location.scheme == 'http')) {
            throw const FormatException();
          }
          await response
              .timeout(const Duration(seconds: 60))
              .map((bytes) {
                size += bytes.length;
                if (size > 2600000000) throw const FormatException();
                progress(size);
                return bytes;
              })
              .pipe(tmp.openWrite());
          if ((await sha256.bind(tmp.openRead()).first).toString() != e.value) {
            throw const FormatException();
          }
          await tmp.rename(file.path);
        } finally {
          if (await tmp.exists()) await tmp.delete();
        }
      }
    } finally {
      client.close(force: true);
    }
  }
}
