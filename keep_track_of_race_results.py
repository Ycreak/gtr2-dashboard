r"""Watch GTR2's race logs and append the results to a TSV file.

The dedicated server drops one log per session into LOG_Dedicated/Results, named
<session>_<date>_<time>_Race.txt. It creates that log the moment a race starts,
with only the track in it, and rewrites the same file with the results once the
race is over. This script polls the folder, pulls the track and the per-driver
times out of the newest race log, and appends them to a TSV file that the React
dashboard reads.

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
from typing import NamedTuple, TypedDict


RESULTS_DIR: str = os.path.expanduser(
    "~/Data/Games/GTR2_PARTY/UserData/LOG_Dedicated/Results"
)
CHECK_INTERVAL: int = 10  # Seconds between file checks

# Matches <session>_<YYYY>_<MM>_<DD>_<HH>_<mm>_<ss>_Race.txt. Only the race
# logs are of interest: the same folder also holds Practice and Qualify logs, and
# a Qualify log written after the race would otherwise look like the newest one.
# The session name may itself contain underscores, so the timestamp is anchored
# to the end of the name. It is zero padded, which makes it sort as text in
# chronological order.
RACE_FILE_PATTERN: re.Pattern[str] = re.compile(
    r"_(\d{4}_\d{2}_\d{2}_\d{2}_\d{2}_\d{2})_Race\.txt$"
)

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


class RaceLog(NamedTuple):
    """One race log on disk, together with the stats used to spot a rewrite.

    Two logs compare equal only when they are the same file at the same size and
    modification time. GTR2 fills in the results by rewriting the log it created
    at race start, so a change in size or mtime on the newest log is what marks
    a race as finished.
    """

    path: str
    size: int
    mtime: float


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


def find_latest_race_log(
    directory: str | os.PathLike[str],
) -> RaceLog | None:
    """Find the most recent race log in a dedicated server results folder.

    Every race gets its own log and old logs are never touched again, so the
    newest one by the timestamp in its name is the race to read. That timestamp
    is used in preference to the modification time, because it says when the
    race was run; the modification time only says when the results were written
    and can be scrambled by copying the folder around. Modification time breaks
    ties instead.

    Args:
        directory: Folder holding the race logs.

    Returns:
        The newest race log with its size and modification time, or None when
        the folder is missing, unreadable, or holds no race logs.
    """
    try:
        names = os.listdir(directory)
    except OSError:
        return None

    # timestamp, path, size, mtime for every race log in the folder
    candidates: list[tuple[str, str, int, float]] = []
    for name in names:
        match = RACE_FILE_PATTERN.search(name)
        if match is None:
            continue

        path = os.path.join(directory, name)
        try:
            info = os.stat(path)
        except OSError:
            continue  # Vanished between listing the folder and stat-ing it.
        candidates.append((match.group(1), path, info.st_size, info.st_mtime))

    if not candidates:
        return None

    _, path, size, mtime = max(candidates, key=lambda c: (c[0], c[3]))
    return RaceLog(path=path, size=size, mtime=mtime)


def parse_race_results(file_path: str | os.PathLike[str]) -> RaceData:
    """Parse one race out of a GTR2 results log.

    The track comes from Scene= under the [Race] section, and each driver comes
    from a [SlotXXX] block. Any field the log omits is None rather than an empty
    string, which the dashboard renders as a dash.

    A race that is still running has no [SlotXXX] blocks yet, so it comes back
    with an empty standings list rather than raising. That is the signal the
    caller uses to tell a race in progress from a finished one.

    Args:
        file_path: Path to a race log, either the one in the results folder or
            the single raceresults.txt a game client writes.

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


def handle_race_log(
    race_log: RaceLog,
    output_file: str | os.PathLike[str],
    push_to: str | None,
) -> str:
    """Append one race log to the TSV and push it, then report what happened.

    A race log appears the moment a race starts and is rewritten with the
    results once it finishes, so a log without any drivers is a race still in
    progress. Those are skipped rather than appended, because appending them
    would record a race with no rows.

    Nothing is raised: a bad log or a full disk is reported in the returned
    message so the watcher carries on instead of dying.

    Args:
        race_log: The newest race log, as returned by find_latest_race_log.
        output_file: Path to the TSV file to append to.
        push_to: An rsync destination, or None to only write the local TSV.

    Returns:
        A one line description of what was done, or of why nothing was written.
    """
    name = os.path.basename(race_log.path)

    # The game writes the results in one go, so a short pause is enough to keep
    # us from reading a half-written log.
    time.sleep(0.5)

    try:
        parsed = parse_race_results(race_log.path)
        if not parsed["standings"]:
            return (
                f"{name} has no driver results yet, "
                "waiting for the race to finish"
            )
        race_id = append_to_tsv(parsed, output_file)
    except Exception as error:
        return f"error processing {name}: {error}"

    message = f"appended race #{race_id} to {output_file}"

    if not push_to:
        return message

    pushed, push_message = push_to_server(output_file, push_to)
    if pushed:
        return f"{message} and pushed it to {push_to}"
    return f"{message}, but PUSH FAILED and local copy is safe: {push_message}"


def main() -> None:
    """Watch the race log folder and append each finished race to the TSV.

    Runs until interrupted. A race counts as new when the newest race log is a
    different file than before, or the same file at a different size or
    modification time, which is what happens when GTR2 rewrites a log it created
    at the start of a race.

    On the first poll the newest log is recorded as a baseline and deliberately
    not processed, so restarting the watcher cannot append the last race twice.

    A failure to parse or write is reported and the loop continues; a failed push
    leaves the local copy intact and is retried on the next race.
    """
    parser = argparse.ArgumentParser(
        description="Watch GTR2 race logs and append TSV results."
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

    print(f"Watching for race logs in {RESULTS_DIR}...")
    print(f"Output target set to: {output_file}")
    if args.push_to:
        print(f"Will push to: {args.push_to}")

    if not os.path.isdir(RESULTS_DIR):
        print(
            f"WARNING: {RESULTS_DIR} does not exist yet. "
            "Waiting for it to appear..."
        )

    last_log: RaceLog | None = None

    while True:
        latest = find_latest_race_log(RESULTS_DIR)

        if latest is None:
            # No race log yet, or the folder is not there. Keep waiting.
            time.sleep(CHECK_INTERVAL)
            continue

        if last_log is None:
            # Baseline only. The newest race has almost certainly been recorded
            # already, so processing it here would append it a second time on
            # every restart.
            last_log = latest
            print(f"Latest race so far: {os.path.basename(latest.path)}")
        elif latest != last_log:
            last_log = latest
            print(f"Change detected in {os.path.basename(latest.path)}")
            print(f"  {handle_race_log(latest, output_file, args.push_to)}")

        time.sleep(CHECK_INTERVAL)


if __name__ == "__main__":
    main()
