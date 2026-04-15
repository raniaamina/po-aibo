import copy
from pathlib import Path
import polib

def parse_po_file(path: Path) -> list[dict]:
    """Parse a PO file and return a list of entry dicts."""
    po = polib.pofile(str(path))
    entries = []
    for entry in po:
        if not entry.msgid:
            continue  # skip header
        entries.append({
            "msgid": entry.msgid,
            "msgstr": entry.msgstr,
            "occurrences": entry.occurrences,
            "comment": entry.comment,
            "translated": bool(entry.msgstr),
        })
    return entries

def save_po_file(source_path: Path, entries: list[dict], output_path: Path) -> None:
    """Write updated translations back to a PO file."""
    po = polib.pofile(str(source_path))
    entry_map = {e["msgid"]: e for e in entries}
    for po_entry in po:
        if po_entry.msgid in entry_map:
            po_entry.msgstr = entry_map[po_entry.msgid]["msgstr"]
    po.save(str(output_path))
