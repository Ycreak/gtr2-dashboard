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

## Recording race results locally

Run the watcher in its own terminal:

```bash
python3 keep_track_of_race_results.py -o public/race_results.tsv
```

It prints which log file it is watching and then waits. Leave it running. After
each race, GTR2 rewrites its log, the script notices within a couple of seconds
and appends the new results to the TSV. The dashboard picks them up on its next
poll.


## TSV format

One row per driver. Rows from the same race share a `race_id`:

```
race_id	date	track	driver	vehicle	qualtime	position	bestlap
1	2026-07-10	Magny-Cours	ApexPredator	Alfa Romeo GTA	0:56.110	1	1:12.890
1	2026-07-10	Magny-Cours	Styx	Mini Cooper 1275S Gr2	0:56.314	2	1:14.076
```

`race_id` exists because **one date can hold several races** — a double-header on
`2026-07-10` is two races sharing that date. The app groups rows by `race_id`, so
without it those races would merge into one oversized standings table.

`position` is the finishing position, or empty for a DNF. The log lists slots in
entry order, so the script works the position out from `RaceTime` and writes that
instead; the race time itself is not stored. Rows stay in slot order, so sort by
`position` to read a race in finishing order.

## Running it on the server

Dux runs a web server at `/var/www/gtr2`. Build locally, then sync the built output over:

```bash
npm run build
rsync -avz --delete --exclude 'race_results.tsv' dist/ nolden.biz:/var/www/gtr2/
```

Then run the python script and push the results to Dux.

```bash
python3 -u keep_track_of_race_results.py -o public/race_results.tsv \
  --push-to nolden.biz:/var/www/gtr2/race_results.tsv
```

Nota bene! This will replace the results file every time on the server. The dedicated server holds the main file with all the races! Keep this server the same for the season.
