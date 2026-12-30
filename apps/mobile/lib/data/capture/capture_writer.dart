import '../../domain/capture/capture.dart';

abstract interface class CaptureWriter {
  Future<void> save(Capture input);
}
