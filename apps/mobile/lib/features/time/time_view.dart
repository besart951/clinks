import 'package:material_ui/material_ui.dart';

import '../../data/contacts/links.dart';
import '../../data/time/location_capture.dart';
import '../../data/time/time_repository.dart';
import '../../domain/shared/dates.dart';
import '../../domain/time/work_time.dart';
import '../shared/date_labels.dart';
import '../shared/mobile_theme.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import '../shared/submit_button.dart';

class TimeView {
  final WorkspaceNavigation nav;
  final TimeSheet time;
  final TimeRepository repo;
  final LocationCapture location;
  final ContactLinks links;
  final DateTime Function() now;
  TimeView(this.nav, this.time, this.repo, this.location, this.links, this.now);
  Label get t => nav.t;

  Future<void> _stamp(String? kind) async {
    final spot = await location.current();
    await repo.clockChange(kind, now(), location: spot);
  }

  Widget _locationButtons(TimeBlock block) {
    final start = block.startLocation;
    final end = block.endLocation;
    if (start == null && end == null) return const SizedBox.shrink();
    return Wrap(
      spacing: 4,
      children: [
        if (start != null)
          IconButton(
            tooltip: t('location_start'),
            visualDensity: VisualDensity.compact,
            icon: const Icon(Icons.location_on_outlined, size: 18),
            onPressed: () => links.coordinates(start.lat, start.lng),
          ),
        if (end != null)
          IconButton(
            tooltip: t('location_end'),
            visualDensity: VisualDensity.compact,
            icon: const Icon(Icons.flag_outlined, size: 18),
            onPressed: () => links.coordinates(end.lat, end.lng),
          ),
      ],
    );
  }

  Widget clockPanel() {
    final today = now(), active = time.running;
    return panel([
      Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  t(active?.kind == 'break' ? 'pause' : 'shift'),
                  style: const TextStyle(color: Colors.white70),
                ),
                Text(
                  durationText(time.minutes(today, now: today)),
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 28,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
          FilledButton.tonalIcon(
            onPressed: () =>
                nav.run(() => _stamp(active?.kind == 'work' ? 'break' : 'work')),
            icon: Icon(active?.kind == 'work' ? Icons.pause : Icons.play_arrow),
            label: Text(
              t(
                active == null
                    ? 'clock_in'
                    : active.kind == 'work'
                    ? 'pause'
                    : 'resume',
              ),
            ),
          ),
        ],
      ),
      if (active != null)
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(
            onPressed: () => nav.run(() => _stamp(null)),
            child: Text(
              t('clock_out'),
              style: const TextStyle(color: Colors.white),
            ),
          ),
        ),
    ], color: navy);
  }

  List<Widget> timePage({
    required bool canScanReceipt,
    required VoidCallback scan,
  }) {
    final today = now(),
        start = dayKey(monday(today)),
        account = time.accounts[today.year];
    final active = time.running;
    final submitted = time.submitted.contains(start);
    return [
      panel([
        title(t('today')),
        Text(
          '${t("shift")}  ${durationText(time.minutes(today, now: today))}   ·   ${t("pause")}  ${durationText(time.minutes(today, now: today, kind: "break"))}',
        ),
        for (final row in time.blocks.where((b) => b.date == dayKey(today)))
          item(
            row.kind == 'work' ? Icons.work_outline : Icons.pause,
            t(row.kind == 'work' ? 'shift' : 'pause'),
            null,
            end: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                _locationButtons(row),
                Text(
                  '${clock(row.start)} – ${row.end == null ? "…" : clock(row.end!)}',
                ),
              ],
            ),
          ),
        if (active == null)
          FilledButton(
            onPressed: () => nav.run(() => _stamp('work')),
            child: Text(t('clock_in')),
          )
        else
          Row(
            spacing: 8,
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () =>
                      nav.run(() => _stamp(active.kind == 'work' ? 'break' : 'work')),
                  icon: Icon(
                    active.kind == 'work' ? Icons.pause : Icons.play_arrow,
                  ),
                  label: Text(t(active.kind == 'work' ? 'pause' : 'resume')),
                ),
              ),
              Expanded(
                child: FilledButton(
                  onPressed: () => nav.run(() => _stamp(null)),
                  child: Text(t('clock_out')),
                ),
              ),
            ],
          ),
        const SizedBox(height: 8),
        Builder(
          builder: (ctx) => Text(
            t('location_hint'),
            style: Theme.of(ctx).textTheme.bodySmall,
          ),
        ),
      ]),
      panel([
        title(t('week')),
        for (int i = 0; i < 7; i++)
          Builder(
            builder: (_) {
              final d = dayOffset(monday(today), i);
              return MobileValueRow(
                dayLabel(d),
                '${durationText(time.minutes(d, now: today))} / ${durationText(time.target(d))}',
              );
            },
          ),
        SubmitButton(
          onPressed: submitted || time.running != null
              ? null
              : () async {
                  await nav.run(() => repo.submit(start));
                },
          child: Text(t(submitted ? 'submitted' : 'submit')),
        ),
      ]),
      if (account != null)
        panel([
          title(t('accounts')),
          MobileValueRow(t("vacation"), '${account.vacationDays}'),
          MobileValueRow(t("overtime"), durationText(account.carryoverMinutes)),
        ]),
      if (canScanReceipt) item(Icons.receipt_long, t('receipt'), scan),
    ];
  }
}
