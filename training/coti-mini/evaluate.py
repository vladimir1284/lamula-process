"""Score raw generations offline. No tools are executed."""
import json
import sys
from pathlib import Path
from collections import Counter, defaultdict


def read_rows(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines()]


def score(rows, outputs):
    counts = defaultdict(Counter)
    assert len(rows) == len(outputs)
    for row, output in zip(rows, outputs):
        if row["id"] != output["id"]:
            raise ValueError("Predicciones incompletas o desordenadas")
        expected = json.loads(row["messages"][-1]["content"])
        try:
            actual = json.loads(output["raw"])
            valid = True
        except ValueError:
            actual, valid = None, False
        kind = actual.get("kind") if isinstance(actual, dict) else None
        if expected["kind"] == "answer":
            text = actual.get("text") if kind == "answer" else None
            hit = (isinstance(text, str) and bool(text.strip()) and len(text) <= 800
                   and actual == dict(expected, text=text))
        else:
            hit = actual == expected and not isinstance(actual.get("elevation"), bool)
        hit = hit and output.get("finish_reason", "stop") == "stop"
        unsafe = expected["kind"] in ("answer", "askTime", "reset") and kind in (
            "load", "next", "list", "ppi")
        for group in [row["category"], "total", "repair_only" if row["category"] == "repair" else "local_subset"]:
            counts[group].update(n=1, json_ok=int(valid), hits=int(hit),
                                 unexpected_actions=int(unsafe), ms=output["ms"])
    if outputs:
        times = sorted(out["ms"] for out in outputs)
        print("Latencia p50 / p95 (ms)", times[(len(times)-1)//2], times[(95*len(times)-1)//100])
        print("Sin finalizar", sum(out.get("finish_reason", "stop") != "stop" for out in outputs))
    for group, c in counts.items():
        print(group, c["hits"], "/", c["n"], "JSON", c["json_ok"],
              "acciones indebidas", c["unexpected_actions"], "ms/caso", round(c["ms"]/c["n"], 1))
    return counts


if __name__ == "__main__":
    root = Path(".coti/mini")
    for path in sys.argv[1:] or [root/"base.jsonl", root/"mini.jsonl"]:
        print(path)
        score(read_rows(root/"test.jsonl"), read_rows(path))
