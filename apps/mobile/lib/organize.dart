part of 'home.dart';

extension _Organize on _HomeState {
  bool get canScan =>
      vm.can('documents.write') ||
      vm.can('contacts.write') ||
      vm.can('finance.read');
  bool get canRecord =>
      vm.can('planner.write') ||
      vm.can('spitex.write') ||
      vm.can('physio.write') ||
      vm.can('contacts.write');
  List<Widget> directory() {
    final roles = vm.rows('party_roles');
    final list = vm.people
        .where(
          (p) =>
              p['display_name'].toString().toLowerCase().contains(
                query.toLowerCase(),
              ) &&
              (role == 'all' ||
                  roles.any(
                    (r) =>
                        r['party_id'] == p['id'] &&
                        switch (role) {
                          'team' => r['role'] == 'employee',
                          'doctors' => r['role'] == 'referrer',
                          'insurers' => r['role'] == 'payer',
                          _ => ['client', 'patient'].contains(r['role']),
                        },
                  )),
        )
        .toList();
    return [
      TextField(
        onChanged: (v) => redraw(() => query = v),
        decoration: InputDecoration(
          hintText: t('search'),
          prefixIcon: const Icon(Icons.search),
        ),
      ),
      if (roles.isNotEmpty) ...[
        const SizedBox(height: 8),
        chips(
          ['all', 'clients', 'team', 'doctors', 'insurers'],
          role,
          (s) => redraw(() => role = s),
        ),
      ],
      const SizedBox(height: 16),
      if (list.isEmpty && repo.hasSynced)
        panel([Text(t('ui.ws.contacts.empty_title'))]),
      for (final p in list)
        Card(
          clipBehavior: Clip.antiAlias,
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 12,
              vertical: 8,
            ),
            leading: ContactAvatar(p['display_name']),
            title: Text(
              p['display_name'],
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
            subtitle: vm.address(p['id']).isEmpty
                ? null
                : Text(vm.address(p['id'])),
            onTap: () => openFile(p['id']),
            trailing: const Icon(Icons.chevron_right),
          ),
        ),
    ];
  }

  Widget taskRow(RowData r) => CheckboxListTile(
    contentPadding: EdgeInsets.zero,
    title: Text(r['title']),
    subtitle: r['due_date'] == null ? null : Text(r['due_date']),
    value: r['status'] == 'done',
    onChanged: !vm.can('planner.write')
        ? null
        : (v) => run(() => repo.tasks.complete(r['id'], v == true)),
  );
  List<Widget> tasks() => [
    if (vm.can('planner.write')) ...[
      FilledButton.icon(
        onPressed: () => newTask(),
        label: Text(t('task')),
        icon: const Icon(Icons.add),
      ),
      const SizedBox(height: 14),
    ],
    for (final done in [false, true])
      panel([
        title(t(done ? 'done' : 'pending')),
        for (final row
            in vm.rows('tasks').where((r) => (r['status'] == 'done') == done))
          taskRow(row),
      ]),
  ];
  Future<void> newTask({String text = '', String? party}) async {
    String value = text;
    String? due;
    String assignee = vm.grant.user;
    await sheet<void>(
      (ctx) => StatefulBuilder(
        builder: (ctx, update) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            title(t('task')),
            MobileTitleField(
              initialValue: value,
              autofocus: true,
              maxLength: 200,
              onChanged: (v) => update(() => value = v),
              label: t('title'),
            ),
            DropdownButtonFormField<String>(
              initialValue: assignee,
              decoration: InputDecoration(labelText: t('assign')),
              isExpanded: true,
              items: [
                DropdownMenuItem(value: vm.grant.user, child: Text(t('me'))),
                for (final u
                    in vm.rows('users').where((r) => r['id'] != vm.grant.user))
                  DropdownMenuItem(
                    value: u['id'] as String,
                    child: Text(vm.userName(u['id'])),
                  ),
              ],
              onChanged: (v) => assignee = v!,
            ),
            item(Icons.event, t('due'), () async {
              final d = await showDatePicker(
                context: ctx,
                firstDate: DateTime(2000),
                lastDate: DateTime(2100),
              );
              if (d != null && ctx.mounted) update(() => due = dayKey(d));
            }, detail: due),
            FilledButton(
              onPressed: value.trim().isEmpty || value.length > 200
                  ? null
                  : () async {
                      if (await run(
                            () => repo.tasks.addTask(
                              value,
                              due,
                              assignee,
                              party: party,
                            ),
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

  List<Widget> more() => [
    panel([
      if (vm.can('planner.read'))
        item(Icons.task_alt, t('tasks'), () => go('tasks')),
      item(Icons.forum_outlined, t('chat'), () => showChat()),
      if (canScan) item(Icons.document_scanner_outlined, t('scanner'), scan),
      if (canRecord)
        item(Icons.keyboard_voice_outlined, t('voice'), () => voice()),
      item(Icons.notifications_none, t('messages'), () => go('messages')),
    ]),
    panel([
      item(
        Icons.shield_outlined,
        t('security'),
        () => page(DevicePage(backend: widget.backend, t: t)),
      ),
      item(Icons.lock_outline, t('lock'), lock),
      item(
        Icons.sync,
        t('sync'),
        () => go('sync'),
        detail: t(online ? 'online' : 'cached'),
      ),
      item(
        Icons.business,
        t('change'),
        () => exit(false),
        detail: vm.grant.tenant.name,
      ),
      title(t('theme')),
      chips(
        ['system', 'light', 'dark'],
        mode.name,
        (v) => redraw(() => mode = ThemeMode.values.byName(v)),
      ),
      item(Icons.logout, t('ui.sign_out'), () => exit(true)),
    ]),
  ];
  Widget notice(RowData row) {
    final raw = row['message'];
    dynamic data = raw;
    if (raw is String) {
      try {
        data = jsonDecode(raw);
      } on FormatException {
        data = raw;
      }
    }
    String? message;
    if (data is Map) {
      final key = data['key'];
      if (key is String &&
          key.startsWith('ui.ws.notification.') &&
          labels.containsKey(key)) {
        final args = data['params'];
        message = t(key).replaceAllMapped(
          RegExp(r'\{(\w+)\}'),
          (m) => args is Map ? args[m[1]]?.toString() ?? '' : '',
        );
      } else {
        message =
            (data[widget.backend.locale] ?? data['de-CH'] ?? data['title'])
                ?.toString();
      }
    } else {
      message = data?.toString();
    }
    return item(
      row['is_read'] == 1
          ? Icons.mark_email_read_outlined
          : Icons.mark_email_unread_outlined,
      message ?? t('messages'),
      () => run(() => repo.markRead(row['id'])),
    );
  }

  List<Widget> messages() => [
    if (vm.rows('notifications').isEmpty) panel([Text(t('empty'))]),
    for (final row in vm.rows('notifications').reversed) panel([notice(row)]),
  ];
  List<Widget> syncPage() => [
    panel([
      title(t(online ? 'online' : 'cached')),
      FutureBuilder(
        future: repo.stats(),
        builder: (_, s) => Text(
          '${t("waiting")} · ${(s.data?.count ?? 0) + vm.rows("pending_actions").length}',
        ),
      ),
      for (final row in vm.rows('pending_actions'))
        item(
          Icons.sync_problem,
          row['failure'] ?? t('waiting'),
          () => run(() => repo.outbox.flush(retry: row['id'])),
          detail: t('retry'),
          end: row['kind'] == 'sync' && row['failure'] != null
              ? IconButton(
                  tooltip: t('discard'),
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    final confirmed = await sheet<bool>(
                      (ctx) => Column(
                        children: [
                          title(t('discard_change')),
                          FilledButton(
                            onPressed: () => Navigator.pop(ctx, true),
                            child: Text(t('discard')),
                          ),
                          TextButton(
                            onPressed: () => Navigator.pop(ctx, false),
                            child: Text(t('cancel')),
                          ),
                        ],
                      ),
                    );
                    if (confirmed == true && mounted) {
                      await run(() => repo.outbox.discardRejected(row['id']));
                    }
                  },
                )
              : null,
        ),
      OutlinedButton(onPressed: check, child: Text(t('retry'))),
    ]),
  ];
  Future<void> quick() async {
    final action = await sheet<String>(
      (ctx) => Column(
        children: [
          for (final (key, icon) in [
            if (vm.care) ('vitals', Icons.monitor_heart_outlined),
            if (canRecord) ('voice', Icons.mic_none),
            if (canScan) ('scanner', Icons.qr_code_scanner),
            if (vm.can('planner.write')) ('task', Icons.add_task),
            if (vm.care) ('handoff', Icons.switch_account_outlined),
          ])
            item(icon, t(key), () => Navigator.pop(ctx, key)),
        ],
      ),
    );
    if (!mounted || action == null) return;
    switch (action) {
      case 'task':
        await newTask();
      case 'scanner':
        await scan();
      case 'voice':
        await voice();
      case 'vitals' || 'handoff':
        final selected = await sheet<RowData>(
          (ctx) => Column(
            children: [
              title(t('visits')),
              for (final v
                  in vm
                      .schedule(DateTime.now())
                      .where(
                        (r) => r['kind'] == 'spitex' && r['party_id'] != null,
                      ))
                item(
                  Icons.person_outline,
                  vm.name(v['party_id']),
                  () => Navigator.pop(ctx, v),
                  detail: clock(stamp(v['starts_at'])),
                ),
            ],
          ),
        );
        if (selected != null && mounted) {
          if (action == 'vitals') {
            await vitals(selected['party_id'], selected);
          } else {
            await showChat(visit: selected);
          }
        }
    }
  }

  Future<void> scan() async {
    await page(ScanPage(capture: repo.capture, can: vm.can, t: t));
  }

  Future<void> voice({String? party, String? clinical, RowData? visit}) async {
    if (party == null) {
      final target = await sheet<String>(
        (ctx) => Column(
          children: [
            title(t('choose')),
            if (vm.can('planner.write'))
              item(Icons.add_task, t('task'), () => Navigator.pop(ctx, 'task')),
            for (final p in vm.people)
              if (allowsDictation(clinicalArea(p["id"], null)))
                item(
                  Icons.person_outline,
                  p['display_name'],
                  () => Navigator.pop(ctx, p['id']),
                ),
          ],
        ),
      );
      if (target == null || !mounted) return;
      if (target != 'task') {
        if (vm.person(target) == null) return;
        party = target;
        clinical = clinicalArea(target, null);
        if (!allowsDictation(clinical)) return;
        if (clinical != null &&
            !await run(
              () => repo.outbox.accessFile(
                target,
                clinical == 'spitex' ? 'client' : 'patient',
              ),
            )) {
          return;
        }
        if (!mounted) return;
      }
    }
    final text = await page<String>(
      VoicePage(t: t, destination: party == null ? t('task') : vm.name(party)),
    );
    if (text == null || !mounted) return;
    if (party != null && clinical != null) {
      await run(() async {
        await repo.care.note(clinical!, party!, visit?['id'], text);
      });
      return;
    }
    if (party != null && vm.can('contacts.write')) {
      await run(() async {
        await repo.comment(party!, text);
      });
      return;
    }
    if (vm.can('planner.write')) await newTask(text: text, party: party);
  }
}
