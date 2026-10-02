# GTR2 Scoreboard

A dashboard for the AOE PARTY GTR2 league results.

GTR2 writes a log file after every race. A small Python script watches that log,
pulls out the track and per-driver times, and appends them to a TSV file. A React
app reads that TSV and renders the championship standings and all-time track
records.

```
raceresults.txt > keep_track_of_race_results.py > public/race_results.tsv > React app
```

## Requirements

- Python 3 — standard library only, nothing to `pip install`
- Node.js 20.19+ or 22.12+ (Vite 8's requirement)

## Running the dashboard

```bash
npm install
npm run dev
```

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


## TSV format

One row per driver. Rows from the same race share a `race_id`:

```
race_id	date	track	driver	vehicle	qualtime	racetime	bestlap
1	2026-07-10	Magny-Cours	ApexPredator	Alfa Romeo GTA	0:56.110	0:06:20.112	1:12.890
1	2026-07-10	Magny-Cours	Styx	Mini Cooper 1275S Gr2	0:56.314	0:06:24.692	1:14.076
```

`race_id` exists because **one date can hold several races** — a double-header on
`2026-07-10` is two races sharing that date. The app groups rows by `race_id`, so
without it those races would merge into one oversized standings table.

## Running it on the server
Dux has a server running at /var/www/gtr2. Easiest is to mount it using sshfs and write appends directly to its version of race_results.tsv.
