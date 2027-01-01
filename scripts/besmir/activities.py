"""Only approved activity names can cross the boundary from unsupervised free text."""

from source_evidence import key, plain_text

GENERIC = "Spitex-Einsatz"
# Only unequivocal task phrases from a dedicated task label are eligible. Other text
# remains available in the private source snapshot, including label text reused as names.
TASKS = {
    "medis richten",
    "medikamente richten",
    "medikamente vorbereiten",
    "medis vorbereiten",
    "medi richten",
    "medi vorbereiten",
    "arztbegleitung",
    "zum arzt begleiten",
    "einkaufen",
    "körperpflege",
    "wundversorgung",
    "grundpflege",
    "duschen",
    "kompressionsstrümpfe anziehen",
    "morgeneinsatz",
    "mittagseinsatz",
    "nachmittageinsatz",
    "abendeinsatz",
}


def activity_title(raw, review):
    label = str(raw or "").strip()
    return plain_text(review.get("title", label if key(label) in TASKS else GENERIC), 200)
