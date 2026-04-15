import pytest


def test_load_rules_empty_when_missing(isolated_data_dir):
    from backend.services.rules_service import load_rules
    assert load_rules("global") == ""


def test_save_and_load_rules(isolated_data_dir):
    from backend.services.rules_service import load_rules, save_rules
    save_rules("global", "# Do not translate URLs")
    assert "URL" in load_rules("global")


def test_merge_rules_concatenates(isolated_data_dir):
    from backend.services.rules_service import merge_rules
    result = merge_rules("# Global rule", "# Project rule")
    assert "# Global rule" in result
    assert "# Project rule" in result
