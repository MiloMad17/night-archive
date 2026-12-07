#!/bin/sh
# Smaller JPEG copies of every target photo for cards and lists (the full photo stays for the
# detail view). 640 and 960 px on the long side, never enlarged.
# Run from the project folder after adding or replacing photos:  sh scripts/make-cards.sh
# (Until 2026-12-04 these were AVIF; some browsers left them blank, so plain JPEG it is.)
mkdir -p images/cards
for f in images/photos/*.jpg; do
  id=$(basename "$f" .jpg)
  long=$(sips -g pixelWidth -g pixelHeight "$f" | awk '/pixel/ {print $2}' | sort -n | tail -1)
  for w in 640 960; do
    out="images/cards/$id-$w.jpg"
    if [ ! -f "$out" ] || [ "$f" -nt "$out" ]; then
      if [ "$long" -gt "$w" ]; then
        sips -s format jpeg -s formatOptions 60 --resampleHeightWidthMax $w "$f" --out "$out" >/dev/null 2>&1 || echo "failed: $f"
      else
        sips -s format jpeg -s formatOptions 60 "$f" --out "$out" >/dev/null 2>&1 || echo "failed: $f"
      fi
    fi
  done
done
echo "cards: $(ls images/cards/*.jpg | wc -l | tr -d ' ') JPEG files, $(du -ch images/cards/*.jpg | tail -1 | cut -f1)"
