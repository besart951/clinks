import 'package:material_ui/material_ui.dart';

import '../../data/capture/capture_writer.dart';
import '../../data/capture/document_scanner.dart';
import '../../domain/capture/scan_kind.dart';
import '../shared/mobile_widgets.dart';
import 'scan_model.dart';
import 'scan_review.dart';

class ScanPage extends StatefulWidget {
  final CaptureWriter capture;
  final DocumentScanner scanner;
  final Future<String?> Function() scanCode;
  final bool Function(String) can;
  final String Function(String) t;
  const ScanPage({
    super.key,
    required this.capture,
    required this.scanner,
    required this.scanCode,
    required this.can,
    required this.t,
  });
  @override
  State<ScanPage> createState() => _ScanState();
}

class _ScanState extends State<ScanPage> {
  late final model = ScanModel(widget.capture, widget.scanner, widget.can);
  String t(String k) => widget.t(k);
  Future<void> save() async {
    if (await model.save() && mounted) Navigator.pop(context);
  }

  void read(ScanKind key) {
    model.read(key, t(key.name), widget.scanCode);
  }

  @override
  void dispose() {
    model.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: model,
    builder: (context, _) => review(context),
  );
  Widget review(BuildContext context) {
    final kind = model.kind, review = model.review, bill = model.bill;
    final busy = model.busy;
    return Scaffold(
      appBar: AppBar(title: Text(t(kind?.name ?? 'scanner'))),
      body: MobileList(
        children: [
          if (busy) const LinearProgressIndicator(),
          if (model.errorKey case final key?)
            Text(
              t(key),
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          if (kind == null)
            for (final source in model.sources)
              Card(
                child: ListTile(
                  leading: Icon(switch (source) {
                    ScanKind.bill => Icons.qr_code,
                    ScanKind.document => Icons.document_scanner_outlined,
                    ScanKind.receipt => Icons.receipt_long,
                    ScanKind.vcard => Icons.person_add_alt,
                  }),
                  title: Text(t(source.name)),
                  onTap: busy ? null : () => read(source),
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
                if (review case CardReview(:final card))
                  SelectableText(
                    [card.name, card.phone, card.email].join('\n'),
                  ),
                if (review case PaperReview(:final file)) ...[
                  Text('PDF · ${file.bytes.length ~/ 1000} KB'),
                  MobileTitleField(
                    initialValue: model.name,
                    label: t('title'),
                    onChanged: (s) => model.name = s,
                  ),
                ],
                if (bill != null)
                  SelectableText(
                    [
                      bill.supplier,
                      bill.iban,
                      bill.reference,
                      bill.message,
                      '${bill.currency} ${bill.amount}',
                    ].join('\n'),
                  ),
                if (kind == ScanKind.receipt)
                  MobileTitleField(
                    label: t('vendor'),
                    onChanged: (s) => model.vendor = s,
                  ),
                if (kind == ScanKind.receipt || bill != null) ...[
                  if (bill?.currency != 'EUR')
                    TextFormField(
                      initialValue: model.amount,
                      readOnly: bill?.amount.isNotEmpty == true,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: InputDecoration(labelText: t('amount')),
                      onChanged: (s) => model.amount = s,
                    ),
                  Text(t('no_payment')),
                ],
                if (model.canSave)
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
