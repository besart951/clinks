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
    refresh = Timer.periodic(const Duration(seconds: 8), (_) => model.load());
  }

  @override
  void dispose() {
    model.dispose();
    input.dispose();
    refresh?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final handoff = widget.visit != null;
    final selected = model.rows;
    final busy = model.busy;
    return Scaffold(
      appBar: AppBar(title: Text(t(handoff ? 'handoff' : 'chat'))),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              if (handoff)
                Text(vm.name(widget.visit!['party_id']))
              else
                DropdownButtonFormField<String>(
                  initialValue: '',
                  isExpanded: true,
                  items: [
                    DropdownMenuItem(value: '', child: Text(t('team'))),
                    for (final u
                        in vm
                            .rows('users')
                            .where((u) => u['id'] != vm.grant.user))
                      DropdownMenuItem(
                        value: u['id'] as String,
                        child: Text(vm.userName(u['id'])),
                      ),
                  ],
                  onChanged: busy
                      ? null
                      : (v) {
                          input.clear();
                          unawaited(model.select(v == '' ? null : v));
                        },
                ),
              Wrap(
                children: [
                  if (model.before != null)
                    TextButton(
                      onPressed: busy ? null : () => model.load(newest: true),
                      child: Text(t('newest')),
                    ),
                  if (selected.length == 100)
                    TextButton(
                      onPressed: busy ? null : () => model.load(older: true),
                      child: Text(t('older')),
                    ),
                ],
              ),
              if (model.failed) Text(t('error.ws.offline')),
              Expanded(
                child: ListView.builder(
                  key: ValueKey(model.before),
                  reverse: true,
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
                                icon: const Icon(
                                  Icons.mark_email_read_outlined,
                                ),
                                tooltip: t('confirm'),
                                onPressed: busy
                                    ? null
                                    : () => model.load(read: r.id),
                              ),
                      ),
                    );
                  },
                ),
              ),
              Row(
                children: [
                  IconButton(
                    onPressed: busy
                        ? null
                        : () async {
                            final text = await Navigator.push<String>(
                              context,
                              MaterialPageRoute(
                                builder: (_) => VoicePage(t: t),
                              ),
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
                      minLines: 1,
                      maxLines: 4,
                      maxLength: 4000,
                      decoration: InputDecoration(hintText: t('message')),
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
              ),
            ],
          ),
        ),
      ),
    );
  }
}
