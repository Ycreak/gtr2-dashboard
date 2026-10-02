"""
This script keeps track of the race results that are automatically logged
by GTR2 after each race. It retrieves from the raceresults.txt all the
useful information, such as the track and the fastest lap times per racer.

The script is a watcher that checks for changes to said file every so often.
New results are appended to the given TSV file and can be visualised by
the dashboard that has been created in React.

Output is one row per driver. Rows belonging to the same race share a
`race_id`, because a single date can contain several races.

run the script as follows:
    $ python3 keep_track_of_race_results.py -o race_results.tsv
"""

import argparse
import os
import re
import subprocess
import time
from datetime import datetime


TARGET_FILE = os.path.expanduser(
    "~/Data/Games/GTR2_PARTY/UserData/Log/Results/raceresults.txt"
)
CHECK_INTERVAL = 2  # Seconds between file checks

TSV_HEADER = [
    "race_id",
    "date",
    "track",
    "driver",
    "vehicle",
    "qualtime",
    "racetime",
    "bestlap",
]


def clean_field(value):
    """Flatten a value so it can never break out of its TSV cell."""
    if value is None:
        return ""
    return re.sub(r"[\t\r\n]+", " ", value).strip()


def extract_track_name(scene_path):
    """Reduce a full scene path to a readable track name.

    GAMEDATA\\LOCATIONS\\Magny-Cours\\NTMagny.TRK  ->  Magny-Cours

    The track is the second-to-last path segment. A value that is already just
    a name is returned unchanged.
    """
    if not scene_path:
        return None

    parts = [part.strip() for part in re.split(r"[\\/]+", scene_path) if part.strip()]
    if len(parts) >= 2:
        return parts[-2]
    return scene_path.strip()


def parse_race_results(file_path):
    with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
        content = f.read()

    date: str = datetime.today().strftime('%Y-%m-%d')

    # Extract Scene under [Race]
    scene_match = re.search(
        r"\[Race\][\s\S]*?Scene=([^\r\n]+)", content, re.IGNORECASE
    )
    track_name = extract_track_name(scene_match.group(1)) if scene_match else None

    # Extract all [SlotXXX] blocks
    slot_blocks = re.findall(
        r"\[Slot\d+\][\s\S]*?(?=\[Slot\d+\]|\[END\]|\Z)",
        content,
        re.IGNORECASE,
    )
    standings = []

    for block in slot_blocks:
        driver = re.search(r"Driver=([^\r\n]+)", block)
        vehicle = re.search(r"Vehicle=([^\r\n]+)", block)
        qualtime = re.search(r"QualTime=([^\r\n]+)", block)
        racetime = re.search(r"RaceTime=([^\r\n]+)", block)
        bestlap = re.search(r"BestLap=([^\r\n]+)", block)

        standings.append({
            "driver": driver.group(1).strip() if driver else None,
            "vehicle": vehicle.group(1).strip() if vehicle else None,
            "qualtime": qualtime.group(1).strip() if qualtime else None,
            "racetime": racetime.group(1).strip() if racetime else None,
            "bestlap": bestlap.group(1).strip() if bestlap else None,
        })

    return {"track": track_name, "date": date, "standings": standings}


def append_to_tsv(data, output_path):
    """Append one race to the TSV. Returns the assigned race_id."""
    is_new_file = not (
        os.path.exists(output_path) and os.path.getsize(output_path) > 0
    )

    race_id = 1
    if not is_new_file:
        highest_id = 0
        with open(output_path, "r", encoding="utf-8") as f:
            for index, line in enumerate(f):
                if index == 0:
                    continue
                first_cell = line.split("\t", 1)[0].strip()
                if first_cell.isdigit():
                    highest_id = max(highest_id, int(first_cell))
        race_id = highest_id + 1

    with open(output_path, "a", encoding="utf-8") as f:
        if is_new_file:
            f.write("\t".join(TSV_HEADER) + "\n")

        for slot in data["standings"]:
            row = [
                str(race_id),
                clean_field(data.get("date")),
                clean_field(data.get("track")),
                clean_field(slot.get("driver")),
                clean_field(slot.get("vehicle")),
                clean_field(slot.get("qualtime")),
                clean_field(slot.get("racetime")),
                clean_field(slot.get("bestlap")),
            ]
            f.write("\t".join(row) + "\n")

    return race_id


def push_to_server(local_path, destination, timeout=60):
    """Copy the TSV to the server with rsync over ssh.

    Returns (ok, message). BatchMode stops ssh from blocking on a password or
    host-key prompt, which would otherwise hang the watcher indefinitely.
    """
    command = [
        "rsync",
        "-avz",
        "-e",
        "ssh -o BatchMode=yes",
        local_path,
        destination,
    ]

    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=timeout
        )
    except FileNotFoundError:
        return False, "rsync is not installed"
    except subprocess.TimeoutExpired:
        return False, f"rsync timed out after {timeout}s"

    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip().replace("\n", " ")
        return False, detail or f"rsync exited {result.returncode}"

    return True, "sent"


def main():
    parser = argparse.ArgumentParser(
        description="Watch GTR2 race log and append TSV results."
    )
    parser.add_argument(
        "-o",
        "--output",
        required=True,
        help="Path to the output TSV file (required)",
    )
    parser.add_argument(
        "--push-to",
        default=None,
        metavar="HOST:PATH",
        help=(
            "After each append, rsync the TSV to this destination, "
            "e.g. nolden.biz:/var/www/gtr2/race_results.tsv"
        ),
    )
    args = parser.parse_args()

    output_file = args.output

    print(f"Watching for updates on {TARGET_FILE}...")
    print(f"Output target set to: {output_file}")
    if args.push_to:
        print(f"Will push to: {args.push_to}")

    if not os.path.exists(TARGET_FILE):
        print(
            f"WARNING: {TARGET_FILE} does not exist yet. "
            "Waiting for it to appear..."
        )

    last_mtime = None

    while True:
        if os.path.exists(TARGET_FILE):
            current_mtime = os.path.getmtime(TARGET_FILE)

            # Check if file has been modified
            if last_mtime is not None and current_mtime != last_mtime:
                print("File update detected! Processing results...")
                # Small pause to ensure file write is complete by the game
                time.sleep(0.5)

                try:
                    parsed_data = parse_race_results(TARGET_FILE)
                    race_id = append_to_tsv(parsed_data, output_file)
                    print(
                        f"Successfully appended race #{race_id} to {output_file}"
                    )

                    if args.push_to:
                        pushed, message = push_to_server(
                            output_file, args.push_to
                        )
                        if pushed:
                            print(f"Pushed to {args.push_to}")
                        else:
                            print(
                                f"Push FAILED, local copy is safe: {message}"
                            )
                except Exception as e:
                    print(f"Error processing file: {e}")

            last_mtime = current_mtime

        time.sleep(CHECK_INTERVAL)


if __name__ == "__main__":
    main()
