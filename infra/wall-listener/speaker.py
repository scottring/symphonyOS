"""Whose voice was that? (Scott, 2026-12-17: "everything working as it does now
for me and Iris, and for anyone else, or if it isn't sure, nothing saves".)

Runs on the Pi. A voice is kept as a list of numbers made from a few read
sentences (enroll.py); no recording is kept and nothing leaves the Pi. It is
not a lock: it stops children changing things by talking, not an impostor.

Unsure counts as a stranger, always: too little speech, a second voice in the
same turn, a missing model or an unreadable file all answer None.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Callable, Optional

import numpy as np

log = logging.getLogger("wall-listener")

RATE = 16000
HOP = 1280  # 80 ms, the listener's frame
VOICES_FILE = Path(os.environ.get("WALL_VOICES", Path.home() / ".config" / "symphony-wall-listener" / "voices.json"))
MODEL_FILE = Path(os.environ.get("WALL_SPEAKER_MODEL", Path.home() / "wall-listener" / "voices" / "wespeaker_en_voxceleb_resnet34_LM.onnx"))

MATCH = 0.45      # the whole turn must sound this much like the person
PART = 0.30       # and so must every part of it long enough to judge
MIN_SPEECH = 0.8  # seconds; less than this can't be judged
GAP = 5           # frames of quiet (0.4 s) that split a turn into parts

Embed = Callable[[np.ndarray], np.ndarray]


def unit(v: np.ndarray) -> np.ndarray:
    v = np.asarray(v, dtype=np.float32)
    return v / (float(np.linalg.norm(v)) or 1.0)


def parts(audio: np.ndarray) -> list[np.ndarray]:
    """The spoken parts of a turn, its pauses left out."""
    n = len(audio) // HOP
    if not n:
        return []
    frames = audio[: n * HOP].reshape(n, HOP)
    level = np.sqrt(np.mean(frames.astype(np.float32) ** 2, axis=1))
    loud = level > max(120.0, 0.08 * float(level.max()))
    out: list[np.ndarray] = []
    run: list[int] = []
    quiet = 0
    for i in range(n):
        if loud[i]:
            run.append(i)
            quiet = 0
        elif run:
            quiet += 1
            if quiet >= GAP:
                out.append(frames[run].reshape(-1))
                run, quiet = [], 0
    if run:
        out.append(frames[run].reshape(-1))
    return out


def load_embedder(model: Path = MODEL_FILE) -> Embed:
    import sherpa_onnx

    if not model.exists():  # sherpa ends the process on a missing file
        raise FileNotFoundError(model)
    ex = sherpa_onnx.SpeakerEmbeddingExtractor(sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(model), num_threads=2))

    def embed(audio: np.ndarray) -> np.ndarray:
        s = ex.create_stream()
        s.accept_waveform(sample_rate=RATE, waveform=audio.astype(np.float32) / 32768.0)
        s.input_finished()
        return unit(np.array(ex.compute(s)))

    return embed


class Speakers:
    """`on` once anyone has been enrolled: from then, only they may save."""

    def __init__(self, file: Path = VOICES_FILE, embed: Optional[Embed] = None):
        self.on = file.exists()
        self.voices: dict[str, np.ndarray] = {}
        self.embed = embed
        if not self.on:
            return
        try:
            self.voices = {name: unit(np.array(v)) for name, v in json.loads(file.read_text()).items()}
            self.embed = embed or load_embedder()
        except Exception as e:  # noqa: BLE001: no match beats a wrong match
            log.error("voices can't be checked, so nobody can save by voice: %s", e)

    @property
    def names(self) -> list[str]:
        return list(self.voices)

    def who(self, audio: np.ndarray) -> Optional[str]:
        if not self.on or not self.voices or not self.embed:
            return None
        try:
            said = [p for p in parts(audio) if len(p)]
            if sum(len(p) for p in said) < MIN_SPEECH * RATE:
                log.info("voice: too short to tell")
                return None
            whole = self.embed(np.concatenate(said))
            name, score = max(((n, float(whole @ v)) for n, v in self.voices.items()), key=lambda x: x[1])
            least = min([float(self.embed(p) @ self.voices[name]) for p in said if len(p) >= MIN_SPEECH * RATE] if len(said) > 1 else [], default=1.0)
            ok = score >= MATCH and least >= PART
            log.info("voice: %s (%.2f, least %.2f)", name if ok else "not sure", score, least)
            return name if ok else None
        except Exception as e:  # noqa: BLE001
            log.warning("voice check failed: %s", e)
            return None


def save_voice(name: str, vector: np.ndarray, file: Path = VOICES_FILE) -> None:
    have = json.loads(file.read_text()) if file.exists() else {}
    have[name] = [round(float(x), 6) for x in unit(vector)]
    file.parent.mkdir(parents=True, exist_ok=True)
    tmp = file.with_suffix(".tmp")
    tmp.write_text(json.dumps(have))
    tmp.chmod(0o600)
    tmp.replace(file)
