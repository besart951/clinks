typedef Capability = bool Function(String);

enum ScanKind {
  bill,
  document,
  receipt,
  vcard;

  bool canRead(Capability can) => switch (this) {
    bill => can('finance.read'),
    document => can('documents.write'),
    receipt => can('documents.write') && can('finance.write'),
    vcard => can('contacts.write'),
  };

  bool canSave(Capability can) =>
      canRead(can) && (this != bill || can('finance.write'));
}
