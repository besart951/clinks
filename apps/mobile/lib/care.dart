part of 'home.dart';

extension _Care on _HomeState {
  String? clinicalArea(String? id, RowData? appointment) {
    final roles = vm
        .rows('party_roles')
        .where((r) => r['party_id'] == id)
        .map((r) => r['role']);
    return vm.care &&
            (appointment?['kind'] == 'spitex' ||
                roles.contains('client') ||
                vm.rows('visit_parties').any((p) => p['id'] == id))
        ? 'spitex'
        : vm.can('physio.read') &&
              (appointment?['kind'] == 'physio' || roles.contains('patient'))
        ? 'physio'
        : null;
  }

  bool allowsDictation(String? clinical) => clinical != null
      ? vm.can('$clinical.write')
      : vm.can('contacts.write') || vm.can('planner.write');
  Future<void> openFile(String? id, {RowData? appointment}) async {
    final clinical = clinicalArea(id, appointment);
    if (id != null &&
        clinical != null &&
        !await run(
          () => repo.outbox.accessFile(
            id,
            clinical == 'spitex' ? 'client' : 'patient',
          ),
        )) {
      return;
    }
    if (!mounted) return;
    final tabs = [
      if (clinical == 'spitex') 'vitals',
      'details',
      if (clinical == 'spitex') 'medicine',
      if (clinical != null && vm.can('$clinical.read')) 'reports',
    ];
    String active = tabs.first;
    Stream<Map<String, Rows>>? measurements;
    Stream<Rows>? entries;
    void selectTab(String tab) {
      active = tab;
      measurements = null;
      entries = null;
    }

    Stream<Rows> recordsFor(String table) => entries ??= repo.care.records(
      table,
      id!,
      visit: table == 'visit_services' ? (appointment?['id']) : null,
    );
    await page(
      Scaffold(
        appBar: AppBar(
          title: Text(
            appointment == null
                ? t('contacts')
                : t(
                    appointment['kind'] == 'spitex' ? 'visits' : 'appointments',
                  ),
          ),
        ),
        body: StatefulBuilder(
          builder: (ctx, update) => ListenableBuilder(
            listenable: vm,
            builder: (ctx, _) {
              final visit = appointment == null
                  ? null
                  : vm
                        .rows('appointments')
                        .where((r) => r['id'] == appointment['id'])
                        .firstOrNull;
              if ((id != null && vm.person(id) == null) ||
                  (appointment != null && visit == null)) {
                return Center(child: Text(t('access')));
              }
              final phone = id == null ? '' : vm.phone(id);
              void call() => launchUrl(Uri(scheme: 'tel', path: phone));
              return MobileList(
                children: [
                  if (id != null)
                    panel([
                      Row(
                        children: [
                          ContactAvatar(vm.name(id), size: 56),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              vm.name(id),
                              style: const TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.w700,
                                letterSpacing: -.35,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (vm.address(id).isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: Text(vm.address(id)),
                        ),
                      if (visit == null && phone.isNotEmpty) ...[
                        const SizedBox(height: 16),
                        FilledButton.icon(
                          onPressed: call,
                          icon: const Icon(Icons.phone_outlined),
                          label: Text(
                            phone,
                            semanticsLabel: '${t('phone')} $phone',
                          ),
                        ),
                      ],
                      if (visit != null || allowsDictation(clinical)) ...[
                        const SizedBox(height: 12),
                        const Divider(height: 1),
                      ],
                      if (visit != null && phone.isNotEmpty)
                        item(Icons.phone, phone, call),
                      if (visit != null && clinical == 'spitex')
                        item(
                          Icons.forum_outlined,
                          t('handoff'),
                          () => showChat(visit: visit),
                        ),
                      if (allowsDictation(clinical))
                        item(Icons.mic_none, t('voice'), () async {
                          await voice(
                            party: id,
                            clinical: clinical,
                            visit: visit,
                          );
                          if (ctx.mounted) update(() {});
                        }),
                    ]),
                  if (tabs.length > 1) ...[
                    chips(tabs, active, (s) => update(() => selectTab(s))),
                    const SizedBox(height: 10),
                  ],
                  if (active == 'details' && visit != null)
                    panel([
                      title(visit['title']),
                      Text(
                        '${clock(stamp(visit["starts_at"]))} – ${clock(stamp(visit["ends_at"]))}',
                      ),
                      Text(visit['notes'] ?? ''),
                      if (visit['kind'] == 'spitex' &&
                          visit['assignee_id'] == null &&
                          visit['status'] != 'done' &&
                          vm.can('calendar.write') &&
                          vm.can('spitex.write') &&
                          vm.can('spitex.read'))
                        OutlinedButton.icon(
                          onPressed: () async {
                            if (await run(() => repo.claim(visit)) && mounted) {
                              notify(t('claimed'));
                            }
                          },
                          icon: const Icon(Icons.person_add_alt),
                          label: Text(t('claim')),
                        ),
                      if (clinical == 'spitex' && id != null) ...[
                        title(t('service')),
                        records('visit_services', recordsFor('visit_services')),
                        OutlinedButton(
                          onPressed: () async {
                            await service(id, visit);
                            if (ctx.mounted) update(() {});
                          },
                          child: Text(t('record')),
                        ),
                      ],
                      if (vm.can('calendar.write') &&
                          (clinical == null || vm.can('$clinical.write')) &&
                          visit['status'] != 'done')
                        FilledButton(
                          onPressed: () =>
                              run(() => repo.care.complete(visit['id'])),
                          child: Text(t('complete')),
                        ),
                    ]),
                  if (active == 'vitals' && id != null) ...[
                    if (vm.can('spitex.read') || visit != null) ...[
                      FilledButton.icon(
                        onPressed: () => vitals(id, visit),
                        icon: const Icon(Icons.add),
                        label: Text(t('record')),
                      ),
                      const SizedBox(height: 12),
                    ],
                    StreamBuilder(
                      stream: measurements ??= repo.care.vitals(id),
                      builder: (ctx, snap) {
                        if (snap.hasError) {
                          return Text(t('ui.ws.state.error_title'));
                        }
                        if (!snap.hasData) {
                          return const CircularProgressIndicator();
                        }
                        final values = snap.data!['vital_signs']!;
                        final limits = snap.data!['vital_limits']!.firstOrNull;
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            if (values.isEmpty)
                              Text(t('empty'))
                            else ...[
                              panel([
                                title(t('seven')),
                                for (final v
                                    in values
                                        .where(
                                          (r) =>
                                              r['systolic'] != null &&
                                              stamp(r['measured_at']).isAfter(
                                                DateTime.now().subtract(
                                                  const Duration(days: 7),
                                                ),
                                              ),
                                        )
                                        .take(14))
                                  Row(
                                    children: [
                                      Text(dayLabel(stamp(v['measured_at']))),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: LinearProgressIndicator(
                                          value: ((v['systolic'] as int) / 250)
                                              .clamp(0, 1),
                                        ),
                                      ),
                                      Text('  ${v["systolic"]}'),
                                    ],
                                  ),
                              ]),
                              for (final v in values)
                                panel([
                                  title(
                                    '${dayLabel(stamp(v["measured_at"]))} ${clock(stamp(v["measured_at"]))}',
                                  ),
                                  ...readings(v, limits),
                                ]),
                            ],
                          ],
                        );
                      },
                    ),
                  ],
                  if (active == 'medicine' && id != null)
                    records('medications', recordsFor('medications')),
                  if (active == 'reports' && id != null)
                    records(
                      '${clinical}_notes',
                      recordsFor('${clinical}_notes'),
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget records(String table, Stream<Rows> data) => StreamBuilder(
    // A new tab must not render the previous table's snapshot while waiting.
    key: ValueKey(table),
    stream: data,
    builder: (ctx, snap) {
      if (snap.hasError) return Text(t('ui.ws.state.error_title'));
      if (!snap.hasData) return const CircularProgressIndicator();
      final items = snap.data!.where(
        (r) =>
            table != 'medications' ||
            (r['valid_from'].compareTo(dayKey(DateTime.now())) <= 0 &&
                (r['stopped_on'] == null ||
                    r['stopped_on'].compareTo(dayKey(DateTime.now())) > 0)),
      );
      if (items.isEmpty) {
        final empty = Text(t('empty'));
        return table == 'visit_services' ? empty : panel([empty]);
      }
      return Column(
        children: [
          for (final r in items)
            panel(switch (table) {
              'medications' => [
                title(r['name']),
                Text(t('doses')),
                Text(
                  [
                    for (final k in ['morning', 'noon', 'evening', 'night'])
                      r['dose_$k'],
                  ].join('   /   '),
                ),
                Text(r['as_needed'] ?? ''),
              ],
              'visit_services' => [
                Text('✓  ${r["activity"]} · ${r["minutes"]} min'),
              ],
              _ => [
                title(r['date']),
                Text(
                  [
                    for (final k in [
                      'subjective',
                      'objective',
                      'assessment',
                      'plan',
                    ])
                      if ((r[k] ?? '').isNotEmpty) r[k],
                  ].join('\n'),
                ),
              ],
            }),
        ],
      );
    },
  );
  List<Widget> readings(RowData row, RowData? limits) {
    final ranges = <String, dynamic>{
      ...defaultVitalLimits,
      if (limits != null)
        ...jsonDecode(limits['limits']) as Map<String, dynamic>,
    };
    final results = <Widget>[];
    for (final (key, label, field, factor) in [
      ('systolic', 'sys', 'systolic', 1),
      ('diastolic', 'dia', 'diastolic', 1),
      ('pulse', 'pulse', 'pulse', 1),
      ('temperature_tenths', 'temp', 'temperatureTenths', 10),
      ('glucose_tenths', 'glucose', 'glucoseTenths', 10),
      ('spo2', 'oxygen', 'spo2', 1),
    ]) {
      final v = row[key];
      if (v == null) continue;
      final range = ranges[field];
      final warn =
          range?['min'] != null && v < range['min'] ||
          range?['max'] != null && v > range['max'];
      results.add(
        MobileValueRow(
          t(label),
          (factor == 1 ? v : v / factor).toString(),
          warning: warn,
        ),
      );
    }
    return results;
  }

  Future<void> vitals(String id, RowData? visit) async {
    final input = <String, String>{};
    String? error;
    await sheet<void>(
      (ctx) => StatefulBuilder(
        builder: (ctx, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            title('${t('vitals')} · ${vm.name(id)}'),
            for (final label in [
              'sys',
              'dia',
              'pulse',
              'glucose',
              'temp',
              'oxygen',
            ])
              Padding(
                padding: const EdgeInsets.only(bottom: 9),
                child: TextField(
                  key: ValueKey(label),
                  decoration: InputDecoration(labelText: t(label)),
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  onChanged: (v) => input[label] = v.trim(),
                ),
              ),
            if (error != null) Text(error!),
            FilledButton(
              onPressed: () async {
                try {
                  final values = parseVitals(input);
                  if (await run(() async {
                        await repo.care.measure(id, visit?['id'], values);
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

  Future<void> service(String id, RowData visit) async {
    List<OrderItem> choices = const [];
    if (!await run(() async {
          choices = await repo.care.prescribed(
            id,
            dayKey(stamp(visit['starts_at'])),
          );
        }) ||
        !mounted) {
      return;
    }
    OrderItem? ordered;
    String activity = '', category = 'a';
    int minutes = 0;
    await sheet<void>(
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
                  ordered = value == null || value < 0 ? null : choices[value];
                }),
              )
            else
              Text(t('extra')),
            if (ordered == null) ...[
              DropdownButtonFormField(
                initialValue: category,
                items: [
                  for (final c in ['a', 'b', 'c'])
                    DropdownMenuItem(
                      value: c,
                      child: Text(
                        t('klv').replaceFirst('{category}', c.toUpperCase()),
                      ),
                    ),
                ],
                onChanged: (v) => category = v!,
              ),
              TextFormField(
                decoration: InputDecoration(labelText: t('activity')),
                initialValue: activity,
                onChanged: (v) => update(() => activity = v.trim()),
              ),
            ],
            TextField(
              decoration: InputDecoration(labelText: t('minutes')),
              keyboardType: TextInputType.number,
              onChanged: (v) => update(() => minutes = int.tryParse(v) ?? 0),
            ),
            FilledButton(
              onPressed:
                  minutes < 1 ||
                      minutes > 600 ||
                      ordered == null &&
                          (activity.isEmpty || activity.length > 200)
                  ? null
                  : () async {
                      if (await run(() async {
                            await repo.care.record((
                              party: id,
                              visit: visit['id'] as String,
                              item:
                                  ordered ??
                                  (activity: activity, category: category),
                              minutes: minutes,
                              extra: ordered == null,
                            ));
                          }) &&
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

RowData parseVitals(Map<String, String> input) {
  final data = <String, int>{};
  for (final (field, key, digits, min, max) in [
    ('sys', 'systolic', 0, 40, 300),
    ('dia', 'diastolic', 0, 20, 200),
    ('pulse', 'pulse', 0, 20, 250),
    ('oxygen', 'spo2', 0, 1, 100),
    ('glucose', 'glucose_tenths', 1, 5, 500),
    ('temp', 'temperature_tenths', 1, 300, 450),
  ]) {
    final text = input[field] ?? '';
    if (text.isEmpty) continue;
    if (!(digits == 0 ? RegExp(r'^\d{1,3}$') : RegExp(r'^\d{1,3}([.,]\d)?$'))
        .hasMatch(text)) {
      throw const FormatException();
    }
    final n = (double.parse(text.replaceAll(',', '.')) * (digits == 1 ? 10 : 1))
        .round();
    if (n < min || n > max) throw const FormatException();
    data[key] = n;
  }
  if (data.isEmpty ||
      data.containsKey('systolic') != data.containsKey('diastolic')) {
    throw const FormatException();
  }
  return data;
}
