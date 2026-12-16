"""The docker-compose stack must only listen on this computer, never the whole network."""

import re
from pathlib import Path

COMPOSE = Path(__file__).resolve().parents[2] / "docker-compose.yml"


def test_every_published_port_is_bound_to_localhost() -> None:
    text = COMPOSE.read_text(encoding="utf-8")
    ports = re.findall(r'^\s*-\s*"([^"]+)"\s*$', text, flags=re.MULTILINE)
    published = [p for p in ports if re.fullmatch(r"[\d.:]+", p)]
    assert published, "expected published ports in docker-compose.yml"
    for mapping in published:
        assert mapping.startswith("127.0.0.1:"), f"{mapping} is reachable from the whole network"
