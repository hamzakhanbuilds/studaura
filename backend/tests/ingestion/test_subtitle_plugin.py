"""Tests for SubtitlePlugin (.srt and .vtt lecture transcripts)."""

from pathlib import Path

from app.ingestion.plugins.subtitle_plugin import SubtitlePlugin
from app.ingestion.registry import PluginRegistry

SRT = """1
00:00:01,000 --> 00:00:04,000
Welcome to lecture three on <i>thermodynamics</i>.

2
00:00:05,500 --> 00:00:09,000
Entropy always increases
in an isolated system.

3
00:01:02,000 --> 00:01:06,000
Next, the Carnot cycle.
"""

VTT = """WEBVTT
Kind: captions

NOTE this is a comment
and should be skipped

intro
00:00.000 --> 00:03.000 align:start
<v Professor>Today we study enzymes.

00:02:10.000 --> 00:02:12.500
Enzymes lower activation energy.
"""


def test_registry_discovers_subtitle_plugin() -> None:
    assert isinstance(
        PluginRegistry.discover().get_plugin(mime_type="", extension=".vtt"), SubtitlePlugin
    )


def test_srt_strips_timing_and_buckets_cues_per_minute(tmp_path: Path) -> None:
    path = tmp_path / "lecture.srt"
    path.write_text(SRT, encoding="utf-8")

    chunks = SubtitlePlugin().extract(path, source_id="src-srt")

    assert [(c.page_number, c.paragraph_index, c.text) for c in chunks] == [
        (1, 0, "Welcome to lecture three on thermodynamics."),
        (1, 1, "Entropy always increases in an isolated system."),
        (2, 0, "Next, the Carnot cycle."),
    ]
    assert all(c.file_type == "srt" for c in chunks)
    assert not any("-->" in c.text for c in chunks)


def test_vtt_skips_header_notes_settings_and_voice_tags(tmp_path: Path) -> None:
    path = tmp_path / "bio.vtt"
    path.write_text(VTT, encoding="utf-8")

    chunks = SubtitlePlugin().extract(path)

    assert [(c.page_number, c.text) for c in chunks] == [
        (1, "Today we study enzymes."),
        (3, "Enzymes lower activation energy."),
    ]
    assert all(c.file_type == "vtt" for c in chunks)
