#!/usr/bin/env bash
# Seriesight demo video — per-scene TTS narration via z-ai CLI.
# Voice: jam (natural British narrator). Speed 1.0 for a paced, natural read.
set -u
OUT="${SERIESIGHT_VIDEO_WORK:-/tmp/video}/audio"
mkdir -p "$OUT"

gen () {
  local file="$1"; shift
  local text="$*"
  if [ -s "$OUT/$file" ]; then echo "skip $file"; return; fi
  echo "→ $file"
  z-ai tts -i "$text" -o "$OUT/$file" --voice jam --speed 1.0 --format wav >/dev/null 2>&1 \
    || z-ai tts -i "$text" -o "$OUT/$file" --voice kazi --speed 1.0 --format wav >/dev/null 2>&1
  [ -s "$OUT/$file" ] && echo "  ok $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT/$file")s" || echo "  FAILED $file"
}

gen s01.wav "Seriesight. The series, in focus. A pre-match coaching workspace for League of Legends teams."
gen s02.wav "From opponent scouting to a versioned draft and multi-game Fearless planning, thirteen connected workspaces in one demo."
gen s03.wav "Judges get one-click fixture access. No registration, no email, no card, and no GRID account."
gen s04.wav "The Command Center opens the preparation loop: fixture-derived metrics, evidence links, and one-click draft setup."
gen s05.wav "Opponent Intelligence turns pick and ban history into tendencies, with Wilson confidence intervals and evidence behind every number."
gen s06.wav "The Draft Room runs a deterministic Fearless engine across best of one, three and five, with transparent recommendations on every step."
gen s07.wav "In the Series Lab, one pick in game one visibly reshapes what is possible in game two."
gen s08.wav "The Playbook sketches compositions, win conditions and key timings in the demo workspace."
gen s09.wav "The Player Hub tracks roster form and development goals in the demo workspace."
gen s10.wav "VOD Review timestamps key moments and tags the lesson for film day in the demo workspace."
gen s11.wav "The Practice Planner schedules scrims, drills and veto meetings in the demo workspace."
gen s12.wav "Seriesight. Open the fixture demo, follow any number back to its evidence, and walk into ban phase already decided."
echo DONE
