def test_prompt_contains_tone():
    from backend.services.prompt_builder import build_system_prompt
    prompt = build_system_prompt(
        source_lang="en", target_lang="id", tone="formal",
        global_rules="", project_rules="", glossary=[]
    )
    assert "formal" in prompt.lower()


def test_prompt_contains_glossary_entries():
    from backend.services.prompt_builder import build_system_prompt
    prompt = build_system_prompt(
        source_lang="en", target_lang="id", tone="formal",
        global_rules="", project_rules="",
        glossary=[{"source": "Submit", "target": "Kirim"}]
    )
    assert "Submit" in prompt
    assert "Kirim" in prompt


def test_prompt_contains_rules():
    from backend.services.prompt_builder import build_system_prompt
    prompt = build_system_prompt(
        source_lang="en", target_lang="id", tone="formal",
        global_rules="Do not translate URLs",
        project_rules="Use product name as-is",
        glossary=[]
    )
    assert "Do not translate URLs" in prompt
    assert "Use product name as-is" in prompt


def test_prompt_skips_empty_sections():
    from backend.services.prompt_builder import build_system_prompt
    prompt = build_system_prompt(
        source_lang="en", target_lang="id", tone="casual",
        global_rules="", project_rules="", glossary=[]
    )
    assert "Glossary" not in prompt
    assert "Rules" not in prompt


def test_user_message_includes_optional_po_context():
    from backend.services.prompt_builder import build_user_message
    msg = build_user_message(
        "Open",
        comment="Menu item to open file",
        occurrences=[("src/menu.py", "42")],
    )
    assert "Menu item to open file" in msg
    assert "src/menu.py:42" in msg
    assert '"Open"' in msg
