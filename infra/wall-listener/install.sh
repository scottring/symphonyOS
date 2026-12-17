#!/bin/bash
# Put the wall listener on the Pi. Run from the Mac:
#   infra/wall-listener/install.sh            (pi@symphony-wall.local)
#
# Gentle on purpose: on 2026-10-13 a plain `pip install` of these libraries
# coincided with the Pi's hardware watchdog rebooting it mid-afternoon. So:
# lowest CPU and disk priority, ready-made wheels only (no compiling), one
# package at a time, and the models are downloaded before the service starts.
set -euo pipefail
HOST=${1:-pi@symphony-wall.local}
HERE=$(cd "$(dirname "$0")" && pwd)

ssh "$HOST" 'mkdir -p ~/wall-listener/voices ~/.config/systemd/user'
scp -q "$HERE"/listener.py "$HERE"/endpoint.py "$HERE"/wake.py "$HERE"/speaker.py "$HERE"/enroll.py "$HERE"/requirements.txt "$HOST":wall-listener/
scp -q "$HERE"/wall-listener.service "$HOST":.config/systemd/user/wall-listener.service

ssh "$HOST" 'bash -s' <<'REMOTE'
set -euo pipefail
cd ~/wall-listener
LOW="nice -n 19 ionice -c3"
[ -x venv/bin/python ] || $LOW python3 -m venv venv
$LOW venv/bin/pip install -q --upgrade pip
while read -r pkg; do
  [ -n "$pkg" ] || continue
  echo "installing $pkg"
  $LOW venv/bin/pip install -q --only-binary=:all: "$pkg"
  sleep 5
done < requirements.txt
# Models now, not on first boot.
$LOW venv/bin/python -c "from faster_whisper import WhisperModel as W; W('tiny.en', compute_type='int8'); W('base.en', compute_type='int8')"
[ -f voices/en_US-lessac-medium.onnx ] || $LOW venv/bin/python -m piper.download_voices --download-dir voices en_US-lessac-medium
# Whose voice it is (speaker.py), 26 MB.
SV=voices/wespeaker_en_voxceleb_resnet34_LM.onnx
if [ ! -f "$SV" ]; then
  $LOW curl -fsSL -o "$SV.part" https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx
  echo "ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b  $SV.part" | sha256sum -c - && mv "$SV.part" "$SV"
fi
systemctl --user daemon-reload
systemctl --user enable --now wall-listener
sleep 3
systemctl --user --no-pager status wall-listener | head -5
REMOTE
