import 'dart:convert';
import 'dart:io';

import 'package:cunning_document_scanner/cunning_document_scanner.dart';

import 'common.dart';
import 'data/store.dart';

int? rappen(String input) {
  final match = RegExp(r'^(\d{1,9})(?:[.,](\d{1,2}))?$')
      .firstMatch(input.trim());
  if (match == null) return null;
  return 100 * int.parse(match[1]!) +
      int.parse((match[2] ?? '').padRight(2, '0'));
}

bool _mod97(String code) {
  var n = 0;
  for (final c in (code.substring(4) + code.substring(0, 4)).codeUnits) {
    n = (c >= 65 ? n * 100 + c - 55 : n * 10 + c - 48) % 97;
  }
  return n == 1;
}

bool _qrRef(String ref) {
  if (!RegExp(r'^\d{27}$').hasMatch(ref)) return false;
  var carry = 0;
  for (final n in ref.codeUnits) {
    carry = const [0, 9, 4, 6, 8, 2, 7, 1, 3, 5][(carry + n - 48) % 10];
  }
  return carry == 0;
}

class SwissBill {
  final String iban, supplier, reference, amount, currency, message;
  const SwissBill(
    this.iban,
    this.supplier,
    this.reference,
    this.amount,
    this.currency,
    this.message,
  );
  static SwissBill parse(String code) {
    final l = const LineSplitter().convert(code);
    if (code.length > 4096 ||
        l.length < 31 ||
        l.length > 34 ||
        l[0] != 'SPC' ||
        l[1] != '0200' ||
        l[2] != '1' ||
        l[4] != 'S' ||
        l[5].trim().isEmpty ||
        l[8].isEmpty ||
        l[9].isEmpty ||
        !RegExp('^[A-Z]{2}\$').hasMatch(l[10]) ||
        l[30] != 'EPD' ||
        l.sublist(11, 18).any((v) => v.isNotEmpty) ||
        !['CHF', 'EUR'].contains(l[19])) {
      throw const FormatException();
    }
    final iban = l[3], type = l[27], ref = l[28];
    if (!RegExp(r'^(CH|LI)\d{7}[A-Z0-9]{12}$').hasMatch(iban) ||
        !_mod97(iban)) {
      throw const FormatException();
    }
    final qr = iban.substring(4, 6) == '30' || iban.substring(4, 6) == '31';
    if (qr != (type == 'QRR') ||
        !switch (type) {
          'QRR' => _qrRef(ref),
          'SCOR' =>
            RegExp(r'^RF\d{2}[A-Z0-9]{1,21}$').hasMatch(ref) && _mod97(ref),
          'NON' => ref.isEmpty,
          _ => false,
        }) {
      throw const FormatException();
    }
    if (l[18].isNotEmpty &&
        (!RegExp(r'^\d{1,9}\.\d{2}$').hasMatch(l[18]) ||
            (rappen(l[18]) ?? 0) == 0)) {
      throw const FormatException();
    }
    return SwissBill(iban, l[5], ref, l[18], l[19], l[29]);
  }
}

class ContactCard {
  final String name, email, phone;
  const ContactCard(this.name, this.email, this.phone);
  static ContactCard parse(String text) {
    final lines = const LineSplitter().convert(
      text.replaceAll(RegExp(r'\r?\n[ \t]'), ''),
    );
    if (text.length > 8192 ||
        lines.length < 3 ||
        lines.first.toUpperCase() != 'BEGIN:VCARD' ||
        lines.last.toUpperCase() != 'END:VCARD') {
      throw const FormatException();
    }
    String field(String key) {
      final row = lines
          .where(
            (l) =>
                l.split(':').first.split(';').first.toUpperCase() == key &&
                l.contains(':'),
          )
          .firstOrNull;
      return row == null ? '' : row.substring(row.indexOf(':') + 1).trim();
    }

    final name = field('FN'),
        phone = field('TEL')
            .replaceFirst(RegExp(r'^tel:', caseSensitive: false), ''),
        email = field('EMAIL');
    if (name.isEmpty ||
        name.length > 200 ||
        phone.isNotEmpty && !RegExp(r'^\+?[\d ()-]{5,30}$').hasMatch(phone) ||
        email.isNotEmpty &&
            !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(email)) {
      throw const FormatException();
    }
    return ContactCard(name, email, phone);
  }
}

class CaptureRepository {
  final WorkspaceStore repo;
  CaptureRepository(this.repo);
  Future<List<int>?> scan() async {
    try {
      final result = await CunningDocumentScanner.scanDocuments(
        output: ScanOutput.pdf,
      );
      if (result?.pdf == null) return null;
      final file = File(result!.pdf!);
      if (result.discardedPages > 0 || await file.length() > 1000000) {
        throw const FormatException('too_large');
      }
      return await file.readAsBytes();
    } finally {
      await CunningDocumentScanner.cleanCache();
    }
  }

  Future<void> contact(ContactCard card) async {
    repo.guard();
    final tenant = repo.grant.tenant.id, id = uuid();
    final names = card.name.split(' ');
    await repo.db.writeTransaction((tx) async {
      await tx.execute(
        "INSERT INTO parties(id,tenant_id,kind,display_name,notes,labels,newsletter,reminders,archived) VALUES(?,?,'person',?,'','[]','none',1,0)",
        [id, tenant, card.name],
      );
      await tx.execute(
        "INSERT INTO party_people(id,tenant_id,party_id,first_name,last_name,salutation,title,gender) VALUES(?,?,?,?,?,'','','')",
        [id, tenant, id, names.take(names.length - 1).join(' '), names.last],
      );
      for (final (channel, value) in [
        ('phone', card.phone),
        ('email', card.email),
      ]) {
        if (value.isNotEmpty) {
          await tx.execute(
            "INSERT INTO party_contact_points(id,tenant_id,party_id,channel,context,value,label,is_primary) VALUES(?,?,?,?,'private',?,'',1)",
            [uuid(), tenant, id, channel, value],
          );
        }
      }
    });
  }

  Future<void> save({
    List<int>? pdf,
    required String title,
    SwissBill? bill,
    int? amount,
    required String vendor,
  }) async {
    repo.guard();
    final tenant = repo.grant.tenant.id, doc = pdf == null ? null : uuid();
    final description = bill == null
        ? title
        : [
            bill.iban,
            bill.reference,
            bill.message,
          ].where((s) => s.isNotEmpty).join(' · ');
    await repo.db.writeTransaction((tx) async {
      if (bill != null &&
          bill.reference.isNotEmpty &&
          await tx.getOptional(
                'SELECT id FROM expenses WHERE tenant_id=? AND instr(description,?)=1 LIMIT 1',
                [tenant, '${bill.iban} · ${bill.reference}'],
              ) !=
              null) {
        throw const FormatException('duplicate');
      }
      if (pdf != null) {
        await tx.execute(
          "INSERT INTO documents(id,tenant_id,name,mime_type,size,data_url,targets,uploaded_by) VALUES(?,?,?,'application/pdf',?,?,'[]',?)",
          [
            doc,
            tenant,
            '$title.pdf',
            pdf.length,
            'data:application/pdf;base64,${base64Encode(pdf)}',
            repo.grant.user,
          ],
        );
      }
      if (amount != null) {
        await tx.execute(
          "INSERT INTO expenses(id,tenant_id,date,description,supplier,category,amount,vat_rate,receipt_id,status) VALUES(?,?,?,?,?,'other',?,0,?,'open')",
          [
            uuid(),
            tenant,
            dayKey(DateTime.now()),
            description,
            vendor,
            amount,
            doc,
          ],
        );
      }
    });
  }
}
