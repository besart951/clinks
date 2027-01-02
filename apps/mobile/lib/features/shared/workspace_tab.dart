import '../../domain/session/workspace_access.dart';

/// Dashboard shortcuts and the navigation bar use the same destinations.
/// The order of primary tabs is the order shown on a phone.
enum WorkspaceTab {
  start,
  visits,
  appointments,
  time,
  contacts,
  more,
  tasks,
  messages,
  sync;

  bool available(WorkspaceAccess grant) => switch (this) {
    visits => grant.hasCare,
    appointments => grant.hasCalendar && !grant.hasCare,
    time => grant.can('time.track'),
    contacts => !grant.spitexFocused && (grant.can('contacts.read') || grant.hasCare),
    tasks => !grant.spitexFocused && grant.can('planner.read'),
    start || more || messages || sync => true,
  };

  static WorkspaceTab? calendarFor(WorkspaceAccess grant) {
    if (visits.available(grant)) return visits;
    if (appointments.available(grant)) return appointments;
    return null;
  }

  static List<WorkspaceTab> primary(WorkspaceAccess grant) => [
    start,
    ?calendarFor(grant),
    if (time.available(grant)) time,
    if (contacts.available(grant)) contacts,
    more,
  ];
}
