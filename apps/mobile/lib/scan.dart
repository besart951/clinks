import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import 'capture.dart';
import 'common.dart';
import 'mobile_widgets.dart';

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

class ScanPage extends StatefulWidget {
  final CaptureRepository capture;
  final bool Function(String) can;
  final String Function(String) t;
  const ScanPage({
    super.key,
    required this.capture,
    required this.can,
    required this.t,
  });
  @override
  State<ScanPage> createState() => _ScanState();
}

class _ScanState extends State<ScanPage> {
  CaptureRepository get capture => widget.capture;
  String t(String k) => widget.t(k);
  String? kind, error;
  List<int>? pdf;
  ContactCard? card;
  SwissBill? bill;
  bool busy = false;
  String name = '', vendor = '', amount = '';
  Future<void> perform(Future<void> Function() work) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await work();
    } on FormatException catch (e) {
      error = t(
        ['too_large', 'duplicate'].contains(e.message) ? e.message : 'invalid',
      );
    } catch (_) {
      error = t('ui.ws.state.error_title');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> read(String key) => perform(() async {
    if (key == 'receipt' || key == 'document') {
      pdf = await capture.scan();
      if (pdf == null) return;
      name = '${t(key)} ${dayKey(DateTime.now())}';
    } else {
      final code = await Navigator.push<String>(
        context,
        MaterialPageRoute(builder: (_) => CameraPage(t('qr'))),
      );
      if (code == null) return;
      if (key == 'bill') {
        bill = SwissBill.parse(code);
        amount = bill!.amount;
        vendor = bill!.supplier;
      } else {
        card = ContactCard.parse(code);
      }
    }
    kind = key;
  });
  Future<void> save() => perform(() async {
    if (card != null) {
      await capture.contact(card!);
    } else {
      final expense = kind != 'document';
      final money = expense ? rappen(amount) : null;
      if (expense && ((money ?? 0) < 1 || vendor.trim().isEmpty) ||
          pdf != null && name.trim().isEmpty) {
        throw const FormatException();
      }
      await capture.save(
        pdf: pdf,
        title: name.trim(),
        bill: bill,
        amount: money,
        vendor: vendor.trim(),
      );
    }
    if (mounted) Navigator.pop(context);
  });
  @override
  Widget build(BuildContext context) {
    final can = widget.can;
    return Scaffold(
      appBar: AppBar(title: Text(t(kind ?? 'scanner'))),
      body: MobileList(
        children: [
          if (busy) const LinearProgressIndicator(),
          if (error != null)
            Text(
              error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          if (kind == null)
            for (final (k, icon) in [
              if (can('finance.read')) ('bill', Icons.qr_code),
              if (can('documents.write'))
                ('document', Icons.document_scanner_outlined),
              if (can('finance.write') && can('documents.write'))
                ('receipt', Icons.receipt_long),
              if (can('contacts.write')) ('vcard', Icons.person_add_alt),
            ])
              Card(
                child: ListTile(
                  leading: Icon(icon),
                  title: Text(t(k)),
                  onTap: busy ? null : () => read(k),
                ),
              )
          else
            MobilePanel(
              spacing: 12,
              children: [
                Text(
                  t('review'),
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                if (card != null)
                  SelectableText(
                    [card!.name, card!.phone, card!.email].join('\n'),
                  ),
                if (pdf != null) ...[
                  Text('PDF · ${pdf!.length ~/ 1000} KB'),
                  MobileTitleField(
                    initialValue: name,
                    label: t('title'),
                    onChanged: (s) => name = s,
                  ),
                ],
                if (bill != null)
                  SelectableText(
                    [
                      bill!.supplier,
                      bill!.iban,
                      bill!.reference,
                      bill!.message,
                      '${bill!.currency} ${bill!.amount}',
                    ].join('\n'),
                  ),
                if (kind == 'receipt')
                  MobileTitleField(
                    label: t('vendor'),
                    onChanged: (s) => vendor = s,
                  ),
                if (kind == 'receipt' || bill != null) ...[
                  if (bill?.currency != 'EUR')
                    TextFormField(
                      initialValue: amount,
                      readOnly: bill?.amount.isNotEmpty == true,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: InputDecoration(labelText: t('amount')),
                      onChanged: (s) => amount = s,
                    ),
                  Text(t('no_payment')),
                ],
                if (bill == null ||
                    bill!.currency == 'CHF' && can('finance.write'))
                  FilledButton(
                    onPressed: busy ? null : save,
                    child: Text(t('save')),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}
