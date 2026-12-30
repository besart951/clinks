import 'package:material_ui/material_ui.dart';

import '../../domain/care/records.dart';
import '../../domain/shared/dates.dart';
import '../shared/date_labels.dart';
import '../shared/mobile_widgets.dart';
import 'vital_fields.dart';

class RecordHistory extends StatelessWidget {
  final RecordKind kind;
  final Stream<List<CareRecord>> records;
  final Label t;
  final DateTime now;
  const RecordHistory(this.kind, this.records, this.t, this.now, {super.key});
  @override
  Widget build(BuildContext context) => StreamBuilder(
    // Never render the previous tab's snapshot while a new stream is loading.
    key: ValueKey(kind),
    stream: records,
    builder: (context, snapshot) {
      if (snapshot.hasError) return Text(t('ui.ws.state.error_title'));
      if (!snapshot.hasData) return const CircularProgressIndicator();
      final date = dayKey(now);
      final items = snapshot.data!.where((row) => row.activeOn(date));
      if (items.isEmpty) {
        final empty = Text(t('empty'));
        return kind == RecordKind.services ? empty : panel([empty]);
      }
      return Column(
        children: [
          for (final row in items)
            panel(switch (row) {
              Medication() => [
                title(row.name),
                Text(t('doses')),
                Text(row.doses.join('   /   ')),
                Text(row.asNeeded),
              ],
              RecordedService() => [
                Text('✓  ${row.activity} · ${row.minutes} min'),
              ],
              CareReport() => [title(row.date), Text(row.text)],
            }),
        ],
      );
    },
  );
}

class VitalHistory extends StatelessWidget {
  final Stream<List<VitalSample>> samples;
  final Label t;
  final DateTime now;
  const VitalHistory(this.samples, this.t, this.now, {super.key});

  @override
  Widget build(BuildContext context) => StreamBuilder(
    stream: samples,
    builder: (context, snapshot) {
      if (snapshot.hasError) return Text(t('ui.ws.state.error_title'));
      if (!snapshot.hasData) return const CircularProgressIndicator();
      final values = snapshot.data!;
      if (values.isEmpty) return Text(t('empty'));
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          panel([
            title(t('seven')),
            for (final sample in recentPressure(values, now))
              Row(
                children: [
                  Text(dayLabel(sample.measuredAt)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: LinearProgressIndicator(
                      value: (sample.systolic! / 250).clamp(0, 1),
                    ),
                  ),
                  Text('  ${sample.systolic}'),
                ],
              ),
          ]),
          for (final sample in values)
            panel([
              title(
                '${dayLabel(sample.measuredAt)} ${clock(sample.measuredAt)}',
              ),
              for (final value in sample.readings)
                MobileValueRow(
                  t(value.field.label),
                  value.display,
                  warning: value.warning,
                ),
            ]),
        ],
      );
    },
  );
}
