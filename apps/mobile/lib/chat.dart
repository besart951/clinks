part of 'home.dart';

extension _Team on _HomeState {
  Future<void> showChat({RowData? visit}) async {
    await page(_Chat(repo: repo.chat, vm: vm, t: t, visit: visit));
  }
}

class _Chat extends StatefulWidget {
  final ChatRepository repo;
  final WorkspaceModel vm;
  final Label t;
  final RowData? visit;
  const _Chat({
    required this.repo,
    required this.vm,
    required this.t,
    this.visit,
  });
  @override
  State<_Chat> createState() => _ChatState();
}

class _ChatState extends State<_Chat> {
  static const _compactField = InputDecoration(
    isDense: false,
    contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
  );
  final input = TextEditingController();
  Timer? refresh;
  late final model = ChatModel(widget.repo, widget.visit?['id']);
  void refreshView() {
    if (mounted) setState(() {});
  }

  String t(String key) => widget.t(key);
  WorkspaceModel get vm => widget.vm;
  @override
  void initState() {
    super.initState();
    model.addListener(refreshView);
    unawaited(model.load());
    refresh = Timer.periodic(
      const Duration(seconds: 8),
      (_) => model.refresh(),
    );
  }

  @override
  void dispose() {
    model.dispose();
    input.dispose();
    refresh?.cancel();
    super.dispose();
  }

  Widget recipientField(bool compact) {
    Widget selected(String name) => Tooltip(
      message: name,
      child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
    );

    final visit = widget.visit;
    if (visit != null) {
      final name = vm.name(visit['party_id']);
      return compact ? selected(name) : Text(name);
    }
    final recipients = {
      '': t('team'),
      for (final u in vm.rows('users').where((u) => u['id'] != vm.grant.user))
        u['id'] as String: vm.userName(u['id']),
    };
    return DropdownButtonFormField<String>(
      initialValue: model.recipient ?? '',
      decoration: compact ? _compactField : const InputDecoration(),
      isExpanded: true,
      itemHeight: null,
      selectedItemBuilder: (_) => recipients.values.map(selected).toList(),
      items: [
        for (final entry in recipients.entries)
          DropdownMenuItem(value: entry.key, child: Text(entry.value)),
      ],
      onChanged: model.busy
          ? null
          : (value) {
              input.clear();
              unawaited(model.select(value == '' ? null : value));
            },
    );
  }

  @override
  Widget build(BuildContext context) {
    final handoff = widget.visit != null;
    final available =
        MediaQuery.sizeOf(context).height -
        MediaQuery.viewInsetsOf(context).bottom -
        MediaQuery.paddingOf(context).vertical;
    // Keep the recipient visible when the keyboard leaves little room for the draft.
    final compact = available < 360;
    // A landscape keyboard with a suggestion bar can leave less than two rows.
    final singleRow =
        available < 152 && MediaQuery.sizeOf(context).width >= 480;
    final recipient = recipientField(compact);
    final title = Text(t(handoff ? 'handoff' : 'chat'));
    return Scaffold(
      appBar: singleRow
          ? null
          : AppBar(
              title: !compact
                  ? title
                  : Row(
                      children: [
                        if (MediaQuery.sizeOf(context).width >= 560) ...[
                          title,
                          const SizedBox(width: 16),
                        ],
                        Expanded(child: recipient),
                      ],
                    ),
            ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 780),
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: 16,
                vertical: compact ? 4 : 12,
              ),
              child: LayoutBuilder(
                builder: (context, box) => Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (!compact)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: recipient,
                      ),
                    Flexible(
                      fit: singleRow ? FlexFit.loose : FlexFit.tight,
                      child: Offstage(offstage: singleRow, child: history()),
                    ),
                    ConstrainedBox(
                      constraints: BoxConstraints(
                        maxHeight: box.maxHeight < 128
                            ? box.maxHeight
                            : box.maxHeight * .7,
                      ),
                      child: composer(compact, singleRow ? recipient : null),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget history() {
    final selected = model.rows;
    final busy = model.busy;
    return CustomScrollView(
      key: ValueKey(model.before),
      reverse: true,
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      slivers: [
        if (model.failed)
          SliverToBoxAdapter(child: Text(t('error.ws.offline'))),
        if (model.before != null)
          SliverToBoxAdapter(
            child: TextButton(
              onPressed: busy ? null : () => model.load(newest: true),
              child: Text(t('newest')),
            ),
          ),
        SliverList.builder(
          itemCount: selected.length,
          itemBuilder: (_, i) {
            final r = selected[i], date = stamp(r.createdAt);
            return Card(
              child: ListTile(
                title: Text(r.body),
                subtitle: Text(
                  '${r.author} · ${dayLabel(date)} ${clock(date)}',
                ),
                trailing: r.read
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.mark_email_read_outlined),
                        tooltip: t('confirm'),
                        onPressed: busy ? null : () => model.load(read: r.id),
                      ),
              ),
            );
          },
        ),
        if (selected.length == 100)
          SliverToBoxAdapter(
            child: TextButton(
              onPressed: busy ? null : () => model.load(older: true),
              child: Text(t('older')),
            ),
          ),
      ],
    );
  }

  Widget composer(bool compact, Widget? recipient) {
    final busy = model.busy;
    return Row(
      children: [
        if (recipient != null) ...[
          const BackButton(),
          Expanded(child: recipient),
        ],
        IconButton(
          onPressed: busy
              ? null
              : () async {
                  final text = await Navigator.push<String>(
                    context,
                    MaterialPageRoute(builder: (_) => VoicePage(t: t)),
                  );
                  if (mounted && text != null) input.text = text;
                },
          tooltip: t('dictate'),
          icon: const Icon(Icons.mic_none),
        ),
        Expanded(
          child: TextField(
            enabled: !busy,
            controller: input,
            style: recipient != null ? const TextStyle(height: 1.2) : null,
            minLines: 1,
            maxLines: compact ? 2 : 4,
            maxLength: 4000,
            decoration: recipient != null
                ? _compactField.copyWith(
                    hintText: t('message'),
                    counterText: '',
                  )
                : InputDecoration(hintText: t('message'), isDense: compact),
          ),
        ),
        IconButton(
          tooltip: t('send'),
          icon: const Icon(Icons.send),
          onPressed: busy
              ? null
              : () async {
                  final text = input.text.trim();
                  if (text.isNotEmpty &&
                      await model.load(text: text) &&
                      mounted) {
                    input.clear();
                  }
                },
        ),
      ],
    );
  }
}
