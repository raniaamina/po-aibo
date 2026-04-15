def build_system_prompt(
    source_lang: str,
    target_lang: str,
    tone: str,
    global_rules: str,
    project_rules: str,
    glossary: list[dict],
) -> str:
    tone_desc = "dengan gaya bahasa formal dan sopan" if tone == "formal" else "dengan gaya bahasa santai dan kasual"
    lines = [
        f"Anda adalah penerjemah profesional {tone_desc}.",
        f"Bahasa sumber: {source_lang}. Bahasa target: {target_lang}.",
        "Kembalikan HANYA hasil terjemahan tanpa penjelasan, catatan, atau tanda kutip.",
    ]

    merged_rules = _merge(global_rules, project_rules)
    if merged_rules:
        lines.append(f"\n## Rules\n{merged_rules}")

    if glossary:
        lines.append("\n## Glossary\nGunakan padanan berikut secara konsisten:")
        for entry in glossary:
            lines.append(f'- "{entry["source"]}" \u2192 "{entry["target"]}"')

    return "\n".join(lines)


def _merge(global_rules: str, project_rules: str) -> str:
    parts = []
    if global_rules.strip():
        parts.append(global_rules.strip())
    if project_rules.strip():
        parts.append(project_rules.strip())
    return "\n\n".join(parts)
