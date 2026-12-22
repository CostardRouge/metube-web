#!/usr/bin/env bash
# Draws demo/clip.mp4, the one file every video of the demo library plays:
# thirty seconds of the paper's colours drifting, with a silent sound track.
# Run by hand when the clip should change (needs ffmpeg); the result is committed.
set -euo pipefail
cd "$(dirname "$0")/.."
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "gradients=s=640x360:r=24:d=30:speed=0.012:n=4:c0=0x1b1813:c1=0xc8a34a:c2=0x5f9a95:c3=0xd9442a" \
  -f lavfi -i "anullsrc=r=44100:cl=stereo" -t 30 \
  -c:v libx264 -profile:v main -pix_fmt yuv420p -crf 32 -preset veryslow -g 48 \
  -c:a aac -b:a 32k -movflags +faststart demo/clip.mp4
ls -l demo/clip.mp4
