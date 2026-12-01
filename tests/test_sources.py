"""Source simulation and record parsing. No database needed."""

import json

import pytest
from conftest import SMALL

from retailiq.bronze import read_records
from retailiq.generator import generate


def _snapshot(folder):
    return {p.relative_to(folder).as_posix(): p.read_bytes()
            for p in folder.rglob("*") if p.is_file()}


def test_same_configuration_produces_identical_files(landing, tmp_path):
    generate(tmp_path / "again", SMALL)
    assert _snapshot(tmp_path / "again") == _snapshot(landing)


def test_clean_payments_equal_clean_net_sales(landing):
    manifests = [json.loads(p.read_text()) for p in sorted(landing.glob("*/manifest.json"))]
    assert len(manifests) == SMALL.months
    for manifest in manifests:
        assert manifest["clean"]["payment_cents"] == manifest["clean"]["net_sales_cents"]


def test_generate_refuses_to_mix_with_existing_files(tmp_path):
    (tmp_path / "keep.txt").write_text("existing")
    with pytest.raises(FileExistsError):
        generate(tmp_path, SMALL)


def test_csv_row_with_wrong_field_count_is_kept_and_flagged():
    records = list(read_records("a,b\n1,2\n3\n", ".csv"))
    assert records[0] == {"a": "1", "b": "2"}
    assert records[1]["_raw"] == ["3"]
    assert "_parse_error" in records[1]


@pytest.mark.parametrize("line", ["{broken", "[1, 2]"])
def test_bad_json_line_is_kept_and_flagged(line):
    [record] = read_records(f"{line}\n", ".jsonl")
    assert record["_raw"] == line
    assert "_parse_error" in record


def test_empty_files_yield_no_records():
    assert list(read_records("", ".csv")) == []
    assert list(read_records("", ".jsonl")) == []
