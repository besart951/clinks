#!/usr/bin/env bash
# Create two synthetic six-second fMP4 HLS clips in a temporary folder.
set -euo pipefail
dest=${1:?output directory required}
encoder=${VIDEO_ENCODER:-libx264}
for profile in physio spitex; do
  folder="$dest/$profile"
  mkdir -p "$folder"
  pattern=testsrc2
  [[ $profile == physio ]] || pattern=smptebars
  ffmpeg -hide_banner -loglevel error -f lavfi -i "$pattern=size=640x360:rate=24" -t 6 \
    -c:v "$encoder" -pix_fmt yuv420p -b:v 700k -g 24 -an -f hls -hls_time 1 -hls_list_size 0 \
    -hls_segment_type fmp4 -hls_segment_filename "$folder/clip-%02d.m4s" "$folder/index.m3u8"
  printf 'WEBVTT\n\n00:00:00.000 --> 00:00:04.000\n%s\n' "$profile" > "$folder/captions.vtt"
done
