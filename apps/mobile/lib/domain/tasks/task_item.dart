typedef TaskItem = ({
  String id,
  String title,
  String? due,
  bool done,
  bool mine,
  bool report,
});

extension TaskCompletion on TaskItem {
  /// A report reminder closed by its recipient stays closed across later reviews.
  bool get canToggle => !report || !done;
}
