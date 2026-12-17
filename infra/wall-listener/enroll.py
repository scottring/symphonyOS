#!/usr/bin/env python3
"""Teach the wall a grown-up's voice. On the Pi, with the listener stopped:

    systemctl --user stop wall-listener
    venv/bin/python enroll.py Name
    systemctl --user start wall-listener

Only from here, never from the wall's screen: a child could enrol themselves.
Stand where you normally talk to the wall. A rising chime means read the next
sentence. Only the numbers are kept (speaker.py), never the sound.
"""

import sys
import time

import numpy as np

from endpoint import Endpointer
from listener import FRAME, RATE, PipeWireSource, chime
from speaker import MATCH, load_embedder, parts, save_voice, unit

SENTENCES = [
    "Hey Symphony, what's for dinner tonight?",
    "Hey Symphony, add milk and eggs to the grocery list.",
    "Hey Symphony, set a timer for ten minutes.",
    "Hey Symphony, remind us to call the plumber on Friday.",
    "Hey Symphony, what do the kids need for school tomorrow?",
    "Hey Symphony, move the dentist to next Tuesday afternoon.",
    "Hey Symphony, yes, approve it and save the changes.",
    "Hey Symphony, we're out of bread, coffee and dish soap.",
]


def record(source: PipeWireSource) -> np.ndarray:
    ep = Endpointer(rate=RATE, frame=FRAME, pause_s=1.5, start_timeout_s=20)
    out = []
    while True:
        f = source.read()
        if f is None:
            continue
        out.append(f)
        verdict = ep.push(f)
        if verdict:
            return np.concatenate(out) if verdict == "speech" else np.zeros(0, dtype=np.int16)


def main() -> int:
    name = sys.argv[1]
    embed = load_embedder()
    got: list[np.ndarray] = []
    for i, text in enumerate(SENTENCES, 1):
        print(f"{i}/{len(SENTENCES)}  {text}", flush=True)
        source = PipeWireSource(None)
        chime(True)
        time.sleep(0.6)
        source.open()
        said = parts(record(source))
        source.close()
        if sum(map(len, said)) < RATE:
            print("   didn't hear enough, skipping", flush=True)
            continue
        got.append(embed(np.concatenate(said)))
    chime(False)
    if len(got) < 5:
        print("Not enough to learn from. Nothing was saved.")
        return 1
    # Each sentence against the others: how surely this voice knows itself.
    scores = [float(v @ unit(np.sum([w for j, w in enumerate(got) if j != i], axis=0))) for i, v in enumerate(got)]
    print("match:", " ".join(f"{s:.2f}" for s in scores), f"(needs {MATCH})")
    if sorted(scores)[1] < MATCH:
        print("These don't sound like one person. Nothing was saved.")
        return 1
    save_voice(name, np.mean(got, axis=0))
    print(f"Saved {name}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
