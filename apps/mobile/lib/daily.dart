part of 'home.dart';

extension _Daily on _HomeState {
  List<Widget> dashboard() {
    final today = DateTime.now(), list = vm.schedule(DateTime.now());
    final next = list
        .where(
          (r) => r['status'] != 'done' && stamp(r['ends_at']).isAfter(today),
        )
        .firstOrNull;
    final pending = vm.mine.where((r) => r['status'] != 'done').toList();
    final notices = vm
        .rows('notifications')
        .where((r) => r['is_read'] == 0)
        .toList();
    final active = vm.running;
    final cards = <Widget>[
      if (vm.hasCalendar)
        stat(
          '${list.where((e) => e['status'] == 'done').length}/${list.length}',
          t(vm.care ? 'visits' : 'appointments'),
          () => go(vm.care ? 'visits' : 'appointments'),
        ),
      if (vm.can('time.track'))
        stat(
          '${durationText(vm.minutes(today))} / ${durationText(vm.target(today))}',
          t('hours'),
          () => go('time'),
        ),
      if (vm.hasCalendar)
        stat(
          '${list.where((e) => e['assignee_id'] == null && e['status'] != 'done').length}',
          t('unassigned'),
          () {
            date = DateTime.now();
            week = false;
            filter = 'unassigned';
            go(vm.care ? 'visits' : 'appointments');
          },
        ),
    ];
    final shortcuts = [
      shortcut(Icons.forum_outlined, 'chat', () => showChat()),
      if (canScan) shortcut(Icons.qr_code_scanner, 'scanner', scan),
      if (canRecord) shortcut(Icons.mic_none_rounded, 'voice', () => voice()),
      if (vm.can('planner.read'))
        shortcut(
          Icons.task_alt,
          'tasks',
          () => go('tasks'),
          count: pending.length,
        ),
    ];
    return [
      if (vm.can('time.track'))
        panel([
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      t(active?['kind'] == 'break' ? 'pause' : 'shift'),
                      style: const TextStyle(color: Colors.white70),
                    ),
                    Text(
                      durationText(vm.minutes(today)),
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
                onPressed: () => run(
                  () => repo.time.clockChange(
                    active?['kind'] == 'work' ? 'break' : 'work',
                    DateTime.now(),
                  ),
                ),
                icon: Icon(
                  active?['kind'] == 'work' ? Icons.pause : Icons.play_arrow,
                ),
                label: Text(
                  t(
                    active == null
                        ? 'clock_in'
                        : active['kind'] == 'work'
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
                onPressed: () =>
                    run(() => repo.time.clockChange(null, DateTime.now())),
                child: Text(
                  t('clock_out'),
                  style: const TextStyle(color: Colors.white),
                ),
              ),
            ),
        ], color: navy),
      if (vm.hasCalendar)
        if (next != null)
          visit(next, featured: true)
        else
          panel([Text(t('none'))]),
      if (cards.isNotEmpty)
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 7,
            children: cards,
          ),
        ),
      panel([
        LayoutBuilder(
          builder: (context, constraints) {
            final minimum = MediaQuery.textScalerOf(context).scale(12) * 6.5;
            final columns = (constraints.maxWidth / minimum).floor().clamp(
              1,
              shortcuts.length,
            );
            final perRow = columns == 3 && shortcuts.length == 4 ? 2 : columns;
            return Wrap(
              alignment: WrapAlignment.center,
              runSpacing: 16,
              children: [
                for (final action in shortcuts)
                  SizedBox(width: constraints.maxWidth / perRow, child: action),
              ],
            );
          },
        ),
      ]),
      title(t('action')),
      panel([
        if (pendingLogin)
          item(Icons.shield_outlined, t('login'), () async {
            await page(DevicePage(backend: widget.backend, t: t));
            if (mounted) await checkLogin();
          }),
        if (!pendingLogin && notices.isEmpty && pending.isEmpty)
          Text(t('nothing')),
        for (final n in notices.take(3)) notice(n),
        for (final task in pending.take(3)) taskRow(task),
      ]),
    ];
  }

  Widget stat(String value, String label, VoidCallback tap) => Expanded(
    child: InkWell(
      onTap: tap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 14),
        margin: const EdgeInsets.only(bottom: 12),
        decoration: BoxDecoration(
          color: palette.surface,
          border: Border.all(color: palette.outlineVariant),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                value,
                maxLines: 1,
                style: const TextStyle(
                  fontSize: 19,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            Text(
              label,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12),
            ),
          ],
        ),
      ),
    ),
  );
  Widget shortcut(
    IconData icon,
    String label,
    VoidCallback tap, {
    int count = 0,
  }) => InkWell(
    onTap: tap,
    child: Column(
      children: [
        Badge.count(
          count: count,
          isLabelVisible: count > 0,
          child: CircleAvatar(
            backgroundColor: palette.primary.withValues(alpha: .10),
            child: Icon(icon, color: palette.primary),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          t(label),
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
        ),
      ],
    ),
  );
  List<Widget> visits() {
    final start = monday(date),
        list = vm
            .schedule(date, week: week)
            .where(
              (r) => switch (filter) {
                'done' => r['status'] == 'done',
                'pending' => r['status'] != 'done',
                'unassigned' =>
                  r['status'] != 'done' && r['assignee_id'] == null,
                _ => true,
              },
            )
            .toList();
    final selected = dayKey(date);
    return [
      Row(
        children: [
          IconButton(
            onPressed: () =>
                redraw(() => date = date.subtract(const Duration(days: 7))),
            icon: const Icon(Icons.chevron_left),
          ),
          Expanded(
            child: Center(
              child: chips(
                ['day', 'week'],
                week ? 'week' : 'day',
                (s) => redraw(() => week = s == 'week'),
              ),
            ),
          ),
          IconButton(
            onPressed: () =>
                redraw(() => date = date.add(const Duration(days: 7))),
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
                    onTap: () => redraw(() {
                      date = d;
                      week = false;
                    }),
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
            onPressed: () => redraw(() => date = DateTime.now()),
            child: Text(t('today')),
          ),
          Text(dayLabel(date)),
        ],
      ),
      chips(
        ['all', 'pending', 'unassigned', 'done'],
        filter,
        (s) => redraw(() => filter = s),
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
                  if (week) Text(dayLabel(stamp(row['starts_at']))),
                  Text(
                    clock(stamp(row['starts_at'])),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  Icon(
                    row['status'] == 'done' ? Icons.check_circle : Icons.circle,
                    color: row['status'] == 'done'
                        ? const Color(0xff138768)
                        : palette.primary,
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

  Widget visit(RowData r, {bool featured = false}) {
    final name = vm.name(r['party_id']),
        location = vm.address(r['party_id']),
        phone = vm.phone(r['party_id']);
    final address = location.isEmpty ? r['location'] ?? '' : location;
    return panel([
      if (featured)
        Text(
          t(r['kind'] == 'spitex' ? 'next' : 'next_meeting'),
          style: TextStyle(fontWeight: FontWeight.w700, color: palette.primary),
        ),
      title(name.isEmpty ? r['title'] : name, size: 20),
      Text(
        '${clock(stamp(r['starts_at']))} – ${clock(stamp(r['ends_at']))}  ·  ${r['title']}',
      ),
      if (address.isNotEmpty) Text(address),
      if ((r['notes'] ?? '').isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Text(r['notes']),
        ),
      const SizedBox(height: 12),
      Wrap(
        spacing: 6,
        runSpacing: 5,
        children: [
          FilledButton(
            onPressed: () => openFile(r['party_id'], appointment: r),
            child: Text(t('open')),
          ),
          if (address.isNotEmpty)
            IconButton.outlined(
              tooltip: t('route'),
              onPressed: () => launchUrl(
                Uri.https('www.google.com', '/maps/dir/', {
                  'api': '1',
                  'destination': address,
                }),
                mode: LaunchMode.externalApplication,
              ),
              icon: const Icon(Icons.directions_outlined),
            ),
          if (phone.isNotEmpty)
            IconButton.outlined(
              tooltip: t('phone'),
              onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
              icon: const Icon(Icons.phone_outlined),
            ),
        ],
      ),
    ]);
  }

  List<Widget> timePage() {
    final today = DateTime.now(),
        start = dayKey(monday(today)),
        account = vm
            .rows('work_time_accounts')
            .where((a) => a['year'] == today.year)
            .firstOrNull;
    final submitted = vm
        .rows('work_time_weeks')
        .any((w) => w['week_start'] == start);
    return [
      panel([
        title(t('today')),
        Text(
          '${t("shift")}  ${durationText(vm.minutes(today))}   ·   ${t("pause")}  ${durationText(vm.minutes(today, kind: "break"))}',
        ),
        for (final row
            in vm
                .rows('work_time_blocks')
                .where((b) => b['date'] == dayKey(today)))
          item(
            row['kind'] == 'work' ? Icons.work_outline : Icons.pause,
            t(row['kind'] == 'work' ? 'shift' : 'pause'),
            null,
            end: Text(
              '${clock(stamp(row["starts_at"]))} – ${row["ends_at"] == null ? "…" : clock(stamp(row["ends_at"]))}',
            ),
          ),
        if (vm.running == null)
          FilledButton(
            onPressed: () =>
                run(() => repo.time.clockChange('work', DateTime.now())),
            child: Text(t('clock_in')),
          )
        else
          OutlinedButton(
            onPressed: () =>
                run(() => repo.time.clockChange(null, DateTime.now())),
            child: Text(t('clock_out')),
          ),
      ]),
      panel([
        title(t('week')),
        for (int i = 0; i < 7; i++)
          Builder(
            builder: (_) {
              final d = monday(today).add(Duration(days: i));
              return MobileValueRow(
                dayLabel(d),
                '${durationText(vm.minutes(d))} / ${durationText(vm.target(d))}',
              );
            },
          ),
        FilledButton(
          onPressed: submitted || vm.running != null
              ? null
              : () => run(() async {
                  await repo.time.submit(start);
                }),
          child: Text(t(submitted ? 'submitted' : 'submit')),
        ),
      ]),
      if (account != null)
        panel([
          title(t('accounts')),
          MobileValueRow(
            t("vacation"),
            '${(vacationGrant(today.year, account["vacation_tenths"], account["employed_from"], account["employed_until"]) + account["carryover_vacation_tenths"]) / 10}',
          ),
          MobileValueRow(
            t("overtime"),
            durationText(account["carryover_minutes"]),
          ),
        ]),
      if (vm.can('finance.write') && vm.can('documents.write'))
        item(Icons.receipt_long, t('receipt'), scan),
    ];
  }
}
