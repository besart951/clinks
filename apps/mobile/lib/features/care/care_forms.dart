import 'package:material_ui/material_ui.dart';

import '../../data/care/care_repository.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/care/records.dart';
import '../../domain/care/vitals.dart';
import '../../domain/shared/dates.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import '../shared/submit_button.dart';
import 'vital_fields.dart';

class CareForms {
  final WorkspaceNavigation nav;
  final CareRecorder care;
  CareForms(this.nav, this.care);
  Label get t => nav.t;

  Future<void> vitals(String id, Visit? visit, String name) async {
    final input = <VitalField, String>{};
    String? error;
    await nav.sheet<void>(
      (ctx) => StatefulBuilder(
        builder: (ctx, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            title('${t('vitals')} · $name'),
            for (final field in const [
              VitalField.systolic,
              VitalField.diastolic,
              VitalField.pulse,
              VitalField.glucoseTenths,
              VitalField.temperatureTenths,
              VitalField.spo2,
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 9),
                child: TextField(
                  key: ValueKey(field.label),
                  decoration: InputDecoration(labelText: t(field.label)),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  onChanged: (v) => input[field] = v.trim(),
                ),
              ),
            if (error != null) Text(error!),
            SubmitButton(
              onPressed: () async {
                try {
                  final values = VitalMeasurements.parse(input);
                  if (await nav.run(() async {
                        await care.measure(id, visit?.id, values);
                      }) &&
                      ctx.mounted) {
                    Navigator.pop(ctx);
                  }
                } on FormatException {
                  update(() => error = t('invalid'));
                }
              },
              child: Text(t('save')),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> service(String id, Visit visit) async {
    List<OrderItem> choices = const [];
    if (!await nav.run(() async {
          choices = await care.prescribed(id, dayKey(visit.start));
        }) ||
        !nav.mounted) {
      return;
    }
    final draft = ServiceDraft();
    await nav.sheet<void>(
      (ctx) => StatefulBuilder(
        builder: (ctx, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            title(t('service')),
            if (choices.isNotEmpty)
              DropdownButtonFormField<int>(
                initialValue: -1,
                isExpanded: true,
                items: [
                  DropdownMenuItem(value: -1, child: Text(t('extra'))),
                  for (final (i, item) in choices.indexed)
                    DropdownMenuItem(
                      value: i,
                      child: Text(
                        '${item.category.toUpperCase()} · ${item.activity}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (value) => update(() {
                  draft.ordered = value == null || value < 0
                      ? null
                      : choices[value];
                }),
              )
            else
              Text(t('extra')),
            if (draft.ordered == null) ...[
              DropdownButtonFormField(
                initialValue: draft.category,
                items: [
                  for (final c in ['a', 'b', 'c'])
                    DropdownMenuItem(
                      value: c,
                      child: Text(
                        t('klv').replaceFirst('{category}', c.toUpperCase()),
                      ),
                    ),
                ],
                onChanged: (v) => draft.category = v!,
              ),
              TextFormField(
                decoration: InputDecoration(labelText: t('activity')),
                initialValue: draft.activity,
                onChanged: (v) => update(() => draft.activity = v.trim()),
              ),
            ],
            TextField(
              decoration: InputDecoration(labelText: t('minutes')),
              keyboardType: TextInputType.number,
              onChanged: (v) =>
                  update(() => draft.minutes = int.tryParse(v) ?? 0),
            ),
            SubmitButton(
              onPressed: !draft.valid
                  ? null
                  : () async {
                      if (await nav.run(
                            () => care.record(draft.value(id, visit.id)),
                          ) &&
                          ctx.mounted) {
                        Navigator.pop(ctx);
                      }
                    },
              child: Text(t('save')),
            ),
          ],
        ),
      ),
    );
  }
}
