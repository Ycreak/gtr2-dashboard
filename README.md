# GTR2 Scoreboard

A dashboard for your GTR2 league results.

GTR2 writes a log file after every race. A small Python script watches that log,
pulls out the track and per-driver times, and appends them to a TSV file. A React
app reads that TSV and renders the championship standings and all-time track
records.

```
raceresults.txt  ──▶  keep_track_of_race_results.py  ──▶  public/race_results.tsv  ──▶  React app
 (written by GTR2)     (watcher, polls every 2s)          (grows after each race)      (reloads every 3s)
```

## Requirements

- Python 3 — standard library only, nothing to `pip install`
- Node.js 20.19+ or 22.12+ (Vite 8's requirement)

## Running the dashboard

```bash
npm install
npm run dev
```

Then open the URL Vite prints, usually <http://localhost:5173>.

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |

## Recording race results

Run the watcher in its own terminal:

```bash
python3 keep_track_of_race_results.py -o public/race_results.tsv
```

It prints which log file it is watching and then waits. Leave it running. After
each race, GTR2 rewrites its log, the script notices within a couple of seconds
and appends the new results to the TSV. The dashboard picks them up on its next
poll.

`-o` is required, and the path matters:

> **Point `-o` at `public/race_results.tsv`.** The React app fetches
> `/race_results.tsv` from that folder. If you write the output anywhere else the
> app keeps showing stale data with no error to explain why.

Stop it with `Ctrl+C`. Your history is safe — the script only ever appends.

### The log file it watches

Hardcoded at `keep_track_of_race_results.py:24`:

```
~/Data/Games/GTR2_PARTY/UserData/Log/Results/raceresults.txt
```

Edit that line if your install lives elsewhere. It is expanded via
`os.path.expanduser`, so `~` resolves to your home directory.

## TSV format

One row per driver. Rows from the same race share a `race_id`:

```
race_id	date	track	driver	vehicle	qualtime	racetime	bestlap
1	2026-07-10	GAMEDATA\LOCATIONS\Magny-Cours\NTMagny.TRK	ApexPredator	Alfa Romeo GTA	0:56.110	0:06:20.112	1:12.890
1	2026-07-10	GAMEDATA\LOCATIONS\Magny-Cours\NTMagny.TRK	Styx	Mini Cooper 1275S Gr2	0:56.314	0:06:24.692	1:14.076
```

`race_id` exists because **one date can hold several races** — a double-header on
`2026-07-10` is two races sharing that date. The app groups rows by `race_id`, so
without it those races would merge into one oversized standings table.

`date` is the day the results were parsed, not a timestamp from the log. Qualifying
times are left empty for races whose log has no `QualTime` entry; those rows simply
score no pole bonus.

## Notes

- **The first change after startup is ignored.** The script records a baseline
  timestamp before watching, so it only reacts to modifications it sees. Re-touch
  the log to force a re-read.
- **There is no de-duplication.** Every detected change appends a new race, even if
  the results are identical to the last one.
- **Tabs and newlines in field values are flattened to spaces**, so a driver name
  can never shift a value into the wrong column.
- `public/race_results.tsv` currently holds sample data so the dashboard renders on a
  fresh clone. It is **not** tracked by git, so a fresh clone has no data file at all
  and the app shows its "Error loading race_results.tsv" banner until the watcher
  creates one. Note that Vite answers a missing file with `index.html` and HTTP 200
  rather than a 404, so the app checks the TSV header before trusting the response.