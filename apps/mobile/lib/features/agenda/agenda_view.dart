import 'package:material_ui/material_ui.dart';

import '../../data/contacts/links.dart';
import '../../domain/agenda/agenda.dart';
import '../../domain/contacts/directory.dart';
import '../../domain/shared/dates.dart';
import '../shared/date_labels.dart';
import '../shared/mobile_theme.dart';
import '../shared/mobile_widgets.dart';
import '../shared/navigation.dart';
import 'agenda_filter.dart';

class AgendaView {
  final WorkspaceNavigation nav;
  final Directory directory;
  final ContactLinks links;
  final Future<void> Function(String?, {Visit? appointment}) openFile;
  AgendaView(this.nav, this.directory, this.links, this.openFile);
  Label get t => nav.t;

  List<Widget> visits(Agenda agenda, AgendaFilter selection) {
    final date = selection.date,
        week = selection.week,
        filter = selection.filter;
    final start = monday(date),
        list = agenda.on(date, week: week, filter: filter);
    final selected = dayKey(date);
    return [
      Row(
        children: [
          IconButton(
            onPressed: () => selection.shiftBack(),
            icon: const Icon(Icons.chevron_left),
          ),
          Expanded(
            child: Center(
              child: chips(
                t,
                ['day', 'week'],
                week ? 'week' : 'day',
                (s) => selection.showWeek(s == 'week'),
              ),
            ),
          ),
          IconButton(
            onPressed: () => selection.shiftForward(),
            icon: const Icon(Icons.chevron_right),
          ),
        ],
      ),
      Row(
        children: [
          for (var i = 0; i < 7; i++)
            Expanded(
              child: Builder(
                builder: (ctx) {
                  final d = DateTime(start.year, start.month, start.day + i);
                  final active = dayKey(d) == selected;
                  return InkWell(
                    onTap: () => selection.showDay(d),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      decoration: BoxDecoration(
                        color: active ? blue : null,
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: Text(
                        '${MaterialLocalizations.of(ctx).narrowWeekdays[d.weekday % 7]}\n${d.day}',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          height: 1.6,
                          fontWeight: FontWeight.bold,
                          color: active ? Colors.white : null,
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
        ],
      ),
      Row(
        children: [
          TextButton(
            onPressed: () => selection.today(),
            child: Text(t('today')),
          ),
          Text(dayLabel(date)),
        ],
      ),
      chips(
        t,
        ['all', 'pending', 'unassigned', 'done'],
        filter,
        (s) => selection.apply(s),
      ),
      const SizedBox(height: 12),
      if (list.isEmpty) panel([Text(t('empty'))]),
      for (final row in list)
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(right: 9, top: 14),
              child: Column(
                children: [
                  if (week) Text(dayLabel(row.start)),
                  Text(
                    clock(row.start),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Icon(
                    row.done ? Icons.check_circle : Icons.circle,
                    color: row.done
                        ? const Color(0xff138768)
                        : nav.palette.primary,
                    size: 14,
                  ),
                ],
              ),
            ),
            Expanded(child: visit(row)),
          ],
        ),
    ];
  }

  Widget visit(Visit r, {bool featured = false}) {
    final name = directory.name(r.party),
        location = directory.address(r.party),
        phone = directory.phone(r.party);
    final address = location.isEmpty ? r.location : location;
    return panel([
      if (featured)
        Text(
          t(r.kind == 'spitex' ? 'next' : 'next_meeting'),
          style: TextStyle(
            fontWeight: FontWeight.w700,
            color: nav.palette.primary,
          ),
        ),
      title(name.isEmpty ? r.title : name, size: 20),
      Text('${clock(r.start)} – ${clock(r.end)}  ·  ${r.title}'),
      if (address.isNotEmpty) Text(address),
      if (r.notes.isNotEmpty)
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(r.notes)),
      const SizedBox(height: 12),
      Wrap(
        spacing: 6,
        runSpacing: 5,
        children: [
          FilledButton(
            onPressed: () => openFile(r.party, appointment: r),
            child: Text(t('open')),
          ),
          if (address.isNotEmpty)
            IconButton.outlined(
              tooltip: t('route'),
              onPressed: () => links.directions(address),
              icon: const Icon(Icons.directions_outlined),
            ),
          if (phone.isNotEmpty)
            IconButton.outlined(
              tooltip: t('phone'),
              onPressed: () => links.call(phone),
              icon: const Icon(Icons.phone_outlined),
            ),
        ],
      ),
    ]);
  }
}
