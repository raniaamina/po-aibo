from pathlib import Path
import polib

def parse_po_file(path: Path) -> list[dict]:
    """Parse a PO file and return a list of entry dicts."""
    po = polib.pofile(str(path))
    entries = []
    for entry in po:
        if not entry.msgid:
            continue  # skip header
        if entry.msgid_plural:
            # Plural entry: msgstr is stored in msgstr_plural dict
            msgstr = entry.msgstr_plural.get(0, "")
            translated = bool(msgstr)
        else:
            msgstr = entry.msgstr
            translated = bool(msgstr)
        entries.append({
            "msgid": entry.msgid,
            "msgid_plural": entry.msgid_plural or "",
            "msgstr": msgstr,
            "occurrences": entry.occurrences,
            "comment": entry.comment,
            "translated": translated,
        })
    return entries

def save_po_file(source_path: Path, entries: list[dict], output_path: Path) -> None:
    """Write updated translations back to a PO file."""
    po = polib.pofile(str(source_path))
    entry_map = {e["msgid"]: e for e in entries}
    for po_entry in po:
        if po_entry.msgid in entry_map:
            msgstr = entry_map[po_entry.msgid]["msgstr"]
            if po_entry.msgid_plural:
                # Preserve existing plural forms, update form 0 (singular)
                po_entry.msgstr_plural[0] = msgstr
            else:
                po_entry.msgstr = msgstr
    po.save(str(output_path))
