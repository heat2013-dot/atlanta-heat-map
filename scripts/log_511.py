"""Log Georgia 511 highway message signs that show travel times (e.g. "I-285 12 MIN").

Run every 15 minutes by .github/workflows/log-511.yml, which keeps the log on the
traffic-log branch. After a few weeks of logging, the times by hour of day and direction
give measured AM-rush, PM-rush and off-peak interstate travel times for the drive-time map.

Usage: GA511_KEY=... python3 scripts/log_511.py <log folder>
Writes, inside the folder:
  signs.json               every sign that has shown a travel time: road, direction, place
  log/YYYY-MM.csv          utc time, sign id, the sign's messages (" | " between pages)
  samples/YYYY-MM-DD.txt   each distinct message seen that day on any sign, to check the format
"""
import csv, json, os, re, sys, time, urllib.request
from pathlib import Path

URL = "https://511ga.org/api/v2/get/messagesigns?format=json&key="
TIME = re.compile(r"\b\d{1,3}\s*(-\s*\d{1,3}\s*)?MIN", re.I)


def main(folder):
    key = os.environ.get("GA511_KEY")
    if not key:
        sys.exit("GA511_KEY is not set")
    out = Path(folder)
    (out / "log").mkdir(parents=True, exist_ok=True)
    (out / "samples").mkdir(exist_ok=True)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(URL + key, timeout=60) as r:
                signs = json.load(r)
            break
        except Exception as e:  # noqa: BLE001
            if attempt == 2:
                raise
            print("retrying after", e)
            time.sleep(20)
    now = time.gmtime()
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", now)

    meta_path = out / "signs.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    rows, seen = [], set()
    for s in signs:
        msgs = [re.sub(r"\s+", " ", m).strip() for m in (s.get("Messages") or []) if m and m.strip()]
        seen.update(msgs)
        if not any(TIME.search(m) for m in msgs):
            continue
        meta[s["Id"]] = {k: s.get(k) for k in ("Name", "Roadway", "DirectionOfTravel", "Latitude", "Longitude", "DeviceDescription")}
        rows.append([stamp, s["Id"], " | ".join(msgs)])

    meta_path.write_text(json.dumps(meta, indent=1, sort_keys=True))
    log = out / "log" / time.strftime("%Y-%m.csv", now)
    new = not log.exists()
    with log.open("a", newline="") as f:
        w = csv.writer(f)
        if new:
            w.writerow(["utc", "sign", "messages"])
        w.writerows(rows)
    sample = out / "samples" / time.strftime("%Y-%m-%d.txt", now)
    old = set(sample.read_text().splitlines()) if sample.exists() else set()
    sample.write_text("\n".join(sorted(old | seen)) + "\n")
    print(f"{stamp}: {len(signs)} signs, {len(rows)} showing travel times")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "traffic-log")
