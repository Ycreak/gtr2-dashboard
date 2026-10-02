r"""Watch GTR2's race log and append the results to a TSV file.

GTR2 rewrites raceresults.txt after every race. This script polls that file,
pulls out the track and the per-driver times, and appends them to a TSV file that
the React dashboard reads.

The output holds one row per driver. Rows belonging to the same race share a
race_id, because a single date can contain several races.

Usage:
    $ python3 keep_track_of_race_results.py -o public/race_results.tsv

    To copy the TSV to the server after every race as well:
    $ python3 keep_track_of_race_results.py -o public/race_results.tsv \
        --push-to nolden.biz:/var/www/gtr2/race_results.tsv
"""

import argparse
import math
import os
import re
import subprocess
import time
from datetime import datetime
from typing import TypedDict


TARGET_FILE: str = os.path.expanduser(
    "~/Data/Games/GTR2_PARTY/UserData/Log/Results/raceresults.txt"
)
CHECK_INTERVAL: int = 2  # Seconds between file checks

TSV_HEADER: list[str] = [
    "race_id",
    "date",
    "track",
    "driver",
    "vehicle",
    "qualtime",
    "position",
    "bestlap",
]


class Slot(TypedDict):
    """One driver's result within a single race.

    racetime is read from the log only to work out finishing order; it is not
    written to the TSV. position is what survives, or None for a DNF.
    """

    driver: str | None
    vehicle: str | None
    qualtime: str | None
    racetime: str | None
    bestlap: str | None
    position: int | None


class RaceData(TypedDict):
    """A parsed race: the track, the date, and every driver's slot."""

    track: str | None
    date: str
    standings: list[Slot]


def clean_field(value: str | None) -> str:
    """Flatten a value so it can never break out of its TSV cell.

    Tabs and newlines in a driver or vehicle name would otherwise shift every
    following value into the wrong column.

    Args:
        value: The raw field value, or None when the log omitted it.

    Returns:
        The value with tabs and newlines collapsed to single spaces and outer
        whitespace stripped. None becomes an empty string.
    """
    if value is None:
        return ""
    return re.sub(r"[\t\r\n]+", " ", value).strip()


def extract_track_name(scene_path: str | None) -> str | None:
    r"""Reduce a full scene path to a readable track name.

    GAMEDATA\LOCATIONS\Magny-Cours\NTMagny.TRK becomes Magny-Cours,
    so the dashboard never has to parse paths itself.

    The track is the second-to-last path segment. A value that is already just a
    name is returned unchanged. Both separators are accepted, so a path using
    forward slashes or doubled separators is handled too.

    Args:
        scene_path: The Scene= value from the log.

    Returns:
        The track name, or None if scene_path is empty or None.
    """
    if not scene_path:
        return None

    parts = [
        part.strip()
        for part in re.split(r"[\\/]+", scene_path)
        if part.strip()
    ]
    if len(parts) >= 2:
        return parts[-2]
    return scene_path.strip()


def race_time_to_ms(value: str | None) -> float:
    """Convert a GTR2 time to milliseconds.

    Args:
        value: A time like "1:12.890" or "0:06:20.112", or "DNF".

    Returns:
        The time in milliseconds, or infinity for DNF and anything
        unparsable, so that non-finishers sort last.
    """
    if not value or value.upper() == "DNF":
        return math.inf

    parts = value.split(":")
    if len(parts) == 3:
        hours, minutes, seconds = parts
    elif len(parts) == 2:
        hours, minutes, seconds = "0", parts[0], parts[1]
    else:
        return math.inf

    try:
        return (
            int(hours) * 3_600_000
            + int(minutes) * 60_000
            + float(seconds) * 1_000
        )
    except ValueError:
        return math.inf


def parse_race_results(file_path: str | os.PathLike[str]) -> RaceData:
    """Parse one race out of a GTR2 results log.

    The track comes from Scene= under the [Race] section, and each driver comes
    from a [SlotXXX] block. Any field the log omits is None rather than an empty
    string, which the dashboard renders as a dash.

    Args:
        file_path: Path to raceresults.txt.

    Returns:
        A RaceData with the track name, today's date, and one Slot per driver.
        Slots stay in the order the log lists them, but each carries the
        finishing position derived from RaceTime, or None for a DNF.

    Raises:
        OSError: If the log cannot be read.
    """
    with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
        content = f.read()

    date: str = datetime.today().strftime("%Y-%m-%d")

    # Extract Scene under [Race]
    scene_match = re.search(
        r"\[Race\][\s\S]*?Scene=([^\r\n]+)", content, re.IGNORECASE
    )
    track_name = (
        extract_track_name(scene_match.group(1)) if scene_match else None
    )

    # Extract all [SlotXXX] blocks
    slot_blocks = re.findall(
        r"\[Slot\d+\][\s\S]*?(?=\[Slot\d+\]|\[END\]|\Z)",
        content,
        re.IGNORECASE,
    )
    standings: list[Slot] = []

    for block in slot_blocks:
        driver = re.search(r"Driver=([^\r\n]+)", block)
        vehicle = re.search(r"Vehicle=([^\r\n]+)", block)
        qualtime = re.search(r"QualTime=([^\r\n]+)", block)
        racetime = re.search(r"RaceTime=([^\r\n]+)", block)
        bestlap = re.search(r"BestLap=([^\r\n]+)", block)

        standings.append(
            {
                "driver": driver.group(1).strip() if driver else None,
                "vehicle": vehicle.group(1).strip() if vehicle else None,
                "qualtime": qualtime.group(1).strip() if qualtime else None,
                "racetime": racetime.group(1).strip() if racetime else None,
                "bestlap": bestlap.group(1).strip() if bestlap else None,
                "position": None,
            }
        )

    # The log lists slots in entry order, so finishing position has to come
    # from RaceTime. Anyone who did not finish keeps no position.
    next_position = 1
    for slot in sorted(
        standings, key=lambda slot: race_time_to_ms(slot["racetime"])
    ):
        if race_time_to_ms(slot["racetime"]) == math.inf:
            continue
        slot["position"] = next_position
        next_position += 1

    return {"track": track_name, "date": date, "standings": standings}


def append_to_tsv(data: RaceData, output_path: str | os.PathLike[str]) -> int:
    """Append one race to the TSV, creating it with a header if needed.

    The race is assigned the next free race_id, found by scanning the existing
    rows for the highest one. The file is only ever appended to, so the
    accumulated history is never rewritten.

    Args:
        data: The race to write, as returned by parse_race_results.
        output_path: Path to the TSV file.

    Returns:
        The race_id assigned to this race, starting at 1.

    Raises:
        OSError: If the TSV cannot be read or written.
    """
    is_new_file = not (
        os.path.exists(output_path) and os.path.getsize(output_path) > 0
    )

    race_id = 1
    if not is_new_file:
        highest_id = 0
        with open(output_path, "r", encoding="utf-8") as f:
            for index, line in enumerate(f):
                if index == 0:
                    continue  # skip the header row
                first_cell = line.split("\t", 1)[0].strip()
                if first_cell.isdigit():
                    highest_id = max(highest_id, int(first_cell))
        race_id = highest_id + 1

    with open(output_path, "a", encoding="utf-8") as f:
        if is_new_file:
            f.write("\t".join(TSV_HEADER) + "\n")

        for slot in data["standings"]:
            position = slot.get("position")
            row = [
                str(race_id),
                clean_field(data.get("date")),
                clean_field(data.get("track")),
                clean_field(slot.get("driver")),
                clean_field(slot.get("vehicle")),
                clean_field(slot.get("qualtime")),
                "" if position is None else str(position),
                clean_field(slot.get("bestlap")),
            ]
            f.write("\t".join(row) + "\n")

    return race_id


def push_to_server(
    local_path: str | os.PathLike[str],
    destination: str,
    timeout: int = 60,
) -> tuple[bool, str]:
    """Copy the TSV to the server with rsync over ssh.

    The whole file is sent each time, so a dropped connection cannot leave a
    half-written race behind. BatchMode=yes stops ssh from blocking on a password
    or host-key prompt, which would otherwise hang the watcher indefinitely.

    Args:
        local_path: Path to the local TSV file.
        destination: An rsync destination, for example
            nolden.biz:/var/www/gtr2/race_results.tsv
        timeout: Seconds to wait for rsync before giving up.

    Returns:
        An ok, message pair. On success the message is "sent"; on failure it
        explains why. Never raises.
    """
    command = [
        "rsync",
        "-avz",
        "-e",
        "ssh -o BatchMode=yes",
        str(local_path),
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


def main() -> None:
    """Watch the GTR2 log and append each new race to the TSV.

    Runs until interrupted. On the first poll a baseline timestamp is recorded
    and deliberately not processed, so only modifications seen after startup
    trigger a write.

    A failure to parse or write is logged and the loop continues; a failed push
    leaves the local copy intact and is retried on the next race.
    """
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

    output_file: str = args.output

    print(f"Watching for updates on {TARGET_FILE}...")
    print(f"Output target set to: {output_file}")
    if args.push_to:
        print(f"Will push to: {args.push_to}")

    if not os.path.exists(TARGET_FILE):
        print(
            f"WARNING: {TARGET_FILE} does not exist yet. "
            "Waiting for it to appear..."
        )

    last_mtime: float | None = None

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
