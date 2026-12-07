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
            "fuzzy": "fuzzy" in entry.flags,
        })
    return entries


def save_po_file(source_path: Path, entries: list[dict], output_path: Path) -> None:
    """Write updated translations back to a PO file."""
    po = polib.pofile(str(source_path))
    entry_map = {e["msgid"]: e for e in entries}
    for po_entry in po:
        if po_entry.msgid in entry_map:
            item = entry_map[po_entry.msgid]
            msgstr = item["msgstr"]
            if po_entry.msgid_plural:
                po_entry.msgstr_plural[0] = msgstr
            else:
                po_entry.msgstr = msgstr
            if "fuzzy" in item:
                if item["fuzzy"] and "fuzzy" not in po_entry.flags:
                    po_entry.flags.append("fuzzy")
                elif not item["fuzzy"] and "fuzzy" in po_entry.flags:
                    po_entry.flags.remove("fuzzy")
    po.save(str(output_path))
