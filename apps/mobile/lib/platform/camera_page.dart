import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

class CameraPage extends StatefulWidget {
  final String title;
  const CameraPage(this.title, {super.key});
  @override
  State<CameraPage> createState() => _CameraPageState();
}

class _CameraPageState extends State<CameraPage> {
  bool found = false;
  final controller = MobileScannerController(formats: [BarcodeFormat.qrCode]);
  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.title)),
    body: MobileScanner(
      controller: controller,
      onDetect: (capture) {
        final code = capture.barcodes.firstOrNull?.rawValue;
        if (!found && code != null && mounted) {
          found = true;
          Navigator.pop(context, code);
        }
      },
    ),
  );
}
