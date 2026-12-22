import { useState, useEffect, useMemo } from "react";
import { NavLink, Navigate, Route, Routes, useMatch, useSearchParams } from "react-router-dom";
import "./App.css";

// ==========================================
// CONFIGURATION CONSTANTS
// ==========================================
const POINTS_SYSTEM = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const BONUS_POINTS_POLE = 3;
const BONUS_POINTS_FASTEST_LAP = 3;
// ==========================================

// --- Types ---

interface RawSlot {
  driver: string | null;
  vehicle: string | null;
  qualtime: string | null;
  position: number | null;
  bestlap: string | null;
  racetime?: string | null;
}

interface RawRace {
  date?: string;
  track: string;
  standings: RawSlot[];
}

interface DriverStats {
  name: string;
  vehicle: string;
  points: number;
  wins: number;
  races: number;
  bestQuals: number;
  fastestLaps: number;
}

interface ProcessedResult {
  driver: string | null;
  vehicle: string | null;
  qualtime: string | null;
  bestlap: string | null;
  driverName: string;
  isDNF: boolean;
  position: number | string;
  ptsEarned: number;
  isFastestQual: boolean;
  isFastestLap: boolean;
}

interface ProcessedRace {
  date?: string;
  trackName: string;
  results: ProcessedResult[];
}

interface TrackLapRecord {
  driver: string;
  vehicle: string;
  bestlap: string;
  lapMs: number;
  date?: string;
}

interface TrackLeaderboard {
  trackName: string;
  topLaps: TrackLapRecord[];
}

// --- Helper Functions ---

const raceTimeToMs = (timeStr: string | null): number => {
  if (!timeStr || timeStr.toUpperCase() === "DNF") return Infinity;
  const parts = timeStr.split(":");
  if (parts.length >= 2) {
    const h = parts.length === 3 ? parseInt(parts[0], 10) : 0;
    const m = parts.length === 3 ? parseInt(parts[1], 10) : parseInt(parts[0], 10);
    const s_ms = parts[parts.length - 1].split(".");
    const s = parseInt(s_ms[0], 10);
    const ms = parseInt(s_ms[1] || "0", 10);
    return h * 3600000 + m * 60000 + s * 1000 + ms;
  }
  return Infinity;
};

// --- TSV Parsing ---

const toPosition = (raw: string): number | null => {
  const value = Number(raw);
  return raw !== "" && Number.isInteger(value) && value > 0 ? value : null;
};

// The position of a racer is derived from their total racetime
const derivePositionsFromRaceTimes = (races: RawRace[]): void => {
  // Non-finishers must sort last without producing Infinity - Infinity = NaN,
  // which would leave the order undefined.
  const timeOf = (slot: RawSlot): number => {
    const ms = raceTimeToMs(slot.racetime ?? null);
    return ms === Infinity ? Number.MAX_SAFE_INTEGER : ms;
  };

  races.forEach((race) => {
    const ranked = [...race.standings].sort((a, b) => timeOf(a) - timeOf(b));
    let nextPosition = 1;
    ranked.forEach((slot) => {
      if (raceTimeToMs(slot.racetime ?? null) === Infinity) return;
      slot.position = nextPosition;
      nextPosition += 1;
    });
  });
};

const parseTsv = (text: string): RawRace[] => {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
  if (lines.length < 2) return [];

  const header = lines[0].split("\t").map((cell) => cell.trim());

  // Vite's dev server answers a missing file with the SPA fallback (index.html,
  // status 200), so a successful response alone does not prove we got data.
  if (!header.includes("race_id") || !header.includes("driver")) {
    throw new Error("Unexpected response: not a race results TSV");
  }

  const hasPositionColumn = header.includes("position");

  //TODO: remove this if the code still works the next LAN party
  const hasLegacyRaceTimeColumn = header.includes("racetime");
  if (!hasPositionColumn && !hasLegacyRaceTimeColumn) {
    throw new Error(
      `Unexpected TSV columns: expected a "position" column but found ` +
        `[${header.join(", ")}]. Regenerate race_results.tsv with ` +
        `keep_track_of_race_results.py.`
    );
  }

  const races: RawRace[] = [];
  let currentRace: RawRace | null = null;
  let currentRaceId: string | null = null;

  for (const line of lines.slice(1)) {
    const cells = line.split("\t");
    const row: Record<string, string> = {};
    header.forEach((key, i) => {
      row[key] = (cells[i] ?? "").trim();
    });

    // A new race_id means a new race block; date alone is not unique.
    if (row.race_id !== currentRaceId) {
      currentRaceId = row.race_id;
      currentRace = { date: row.date, track: row.track, standings: [] };
      races.push(currentRace);
    }

    currentRace?.standings.push({
      driver: row.driver || null,
      vehicle: row.vehicle || null,
      qualtime: row.qualtime || null,
      position: toPosition(row.position),
      bestlap: row.bestlap || null,
      racetime: row.racetime || null,
    });
  }

  if (!hasPositionColumn) {
    derivePositionsFromRaceTimes(races);
  }

  return races;
};

// --- Championship Processing ---

const processRace = (race: RawRace): ProcessedRace => {
  const qualTimesMs = race.standings
  .map((s) => raceTimeToMs(s.qualtime))
  .filter((ms) => ms < Infinity);
  const minQualTimeMs = qualTimesMs.length > 0 ? Math.min(...qualTimesMs) : Infinity;

  const bestLapTimesMs = race.standings
  .map((s) => raceTimeToMs(s.bestlap))
  .filter((ms) => ms < Infinity);
  const minBestLapTimeMs = bestLapTimesMs.length > 0 ? Math.min(...bestLapTimesMs) : Infinity;

  // Finishers in position order, then anyone who did not finish.
  const standings = [...race.standings].sort(
    (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity)
  );

  const results: ProcessedResult[] = standings.map((slot) => {
    const driverName = slot.driver || "Unknown";
    const vehicle = slot.vehicle || "Unknown";
    const position = slot.position;

    const slotQualMs = raceTimeToMs(slot.qualtime);
    const isFastestQual = slotQualMs === minQualTimeMs && minQualTimeMs !== Infinity;

    const slotBestLapMs = raceTimeToMs(slot.bestlap);
    const isFastestLap = slotBestLapMs === minBestLapTimeMs && minBestLapTimeMs !== Infinity;

    let ptsEarned = 0;
    if (position !== null && position <= POINTS_SYSTEM.length) {
      ptsEarned += POINTS_SYSTEM[position - 1];
    }
    if (isFastestQual) ptsEarned += BONUS_POINTS_POLE;
    if (isFastestLap) ptsEarned += BONUS_POINTS_FASTEST_LAP;

    return {
      ...slot,
      driverName,
      vehicle,
      isDNF: position === null,
      position: position ?? "-",
      ptsEarned,
      isFastestQual,
      isFastestLap,
    };
  });

  return {
    date: race.date,
    trackName: race.track || "Unknown Track",
    results,
  };
};

const computeChampionship = (processedRaces: ProcessedRace[]): DriverStats[] => {
  const driversMap: Record<string, DriverStats> = {};

  processedRaces.forEach((race) => {
    race.results.forEach((result) => {
      const driver =
      driversMap[result.driverName] ??
      {
        name: result.driverName,
        vehicle: result.vehicle || "Unknown",
        points: 0,
        wins: 0,
        races: 0,
        bestQuals: 0,
        fastestLaps: 0,
      };
      driversMap[result.driverName] = driver;

      driver.races += 1;
      driver.vehicle = result.vehicle || "Unknown";
      driver.points += result.ptsEarned;
      if (result.position === 1) driver.wins += 1;
      if (result.isFastestQual) driver.bestQuals += 1;
      if (result.isFastestLap) driver.fastestLaps += 1;
    });
  });

  return Object.values(driversMap).sort(
    (a, b) => b.points - a.points || b.wins - a.wins
  );
};

// --- Track Flags ---

// Track names in the TSV carry layout suffixes (Magny-Cours-Club, Zandvoort07),
// so match on a stable part of the name instead of the full string.
const TRACK_FLAGS: Array<{ match: string; flag: string; country: string }> = [
  { match: "magny-cours", flag: "🇫🇷", country: "France" },
  { match: "anderstorp", flag: "🇸🇪", country: "Sweden" },
  { match: "donington", flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", country: "England" },
  { match: "glencehill", flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿", country: "Scotland" },
  { match: "lagunaseca", flag: "🇺🇸", country: "United States" },
  { match: "monza", flag: "🇮🇹", country: "Italy" },
  { match: "oesterreich", flag: "🇦🇹", country: "Austria" },
  { match: "oschersleben", flag: "🇩🇪", country: "Germany" },
  { match: "spa", flag: "🇧🇪", country: "Belgium" },
  { match: "zandvoort", flag: "🇳🇱", country: "Netherlands" },
];

const TrackFlag = ({ trackName }: { trackName: string }) => {
  const track = TRACK_FLAGS.find(({ match }) =>
    trackName.toLowerCase().includes(match)
  );
  if (!track) return null;

  return (
    <span
    className="track-flag"
    role="img"
    aria-label={track.country}
    title={track.country}
    >
    {track.flag}
    </span>
  );
};

// --- Components ---

const PositionChangeIndicator = ({ delta }: { delta: number | null | undefined }) => {
  if (!delta) return null;

  const places = Math.abs(delta);
  const label = `${places} place${places === 1 ? "" : "s"}`;

  return (
    <span
    className={`change-indicator ${delta > 0 ? "up" : "down"}`}
    title={delta > 0 ? `Gained ${label}` : `Lost ${label}`}
    >
    <svg viewBox="0 0 10 10" aria-hidden="true">
    <path
    d={delta > 0 ? "M5 0.5 L9.5 9.5 L0.5 9.5 Z" : "M5 9.5 L0.5 0.5 L9.5 0.5 Z"}
    fill="currentColor"
    />
    </svg>
    </span>
  );
};

interface ChampionshipTableProps {
  championship: DriverStats[];
  raceCount: number;
  maxWins: number;
  maxBestQuals: number;
  maxFastestLaps: number;
  selectedDate: string;
  positionChanges: ReadonlyMap<string, number | null>;
}

const ChampionshipTable = ({
  championship,
  raceCount,
  maxWins,
  maxBestQuals,
  maxFastestLaps,
  selectedDate,
  positionChanges,
}: ChampionshipTableProps) => (
  <div className="card">
  <div className="header">
  <h1>
  {selectedDate === "All"
    ? "GTR2 Overall Championship"
    : `Event Standings: ${selectedDate}`}
    </h1>
    <div className="badge">
    {raceCount} Race{raceCount !== 1 ? "s" : ""}
    </div>
    </div>
    <div className="table-wrap">
    <table>
    <thead>
    <tr>
    <th className="pos">Pos</th>
    <th>Driver</th>
    <th className="text-center stat-col">Races</th>
    <th className="text-center stat-col">Wins</th>
    <th className="text-center stat-col">Poles</th>
    <th className="text-center stat-col">Fastest Laps</th>
    <th className="points-total">PTS</th>
    </tr>
    </thead>
    <tbody>
    {championship.map((driver, idx) => {
      const pos = idx + 1;
      const posClass = pos === 1 ? "p1" : pos === 2 ? "p2" : pos === 3 ? "p3" : "";

      const isTopWins = driver.wins > 0 && driver.wins === maxWins;
      const isTopQuals = driver.bestQuals > 0 && driver.bestQuals === maxBestQuals;
      const isTopFastestLaps =
      driver.fastestLaps > 0 && driver.fastestLaps === maxFastestLaps;

      return (
        <tr key={driver.name}>
        <td className={`pos ${posClass}`}>
        <span className="roundel">{pos}</span>
        </td>
        <td>
        <div className="driver-name">
        {driver.name}
        <PositionChangeIndicator delta={positionChanges.get(driver.name)} />
        </div>
        <div className="driver-meta">
        <span>{driver.races} races</span>
        {driver.wins > 0 && (
          <span className={isTopWins ? "fastest-time" : ""}>{driver.wins} wins</span>
        )}
        {driver.bestQuals > 0 && (
          <span className={isTopQuals ? "fastest-time" : ""}>{driver.bestQuals} poles</span>
        )}
        {driver.fastestLaps > 0 && (
          <span className={isTopFastestLaps ? "fastest-time" : ""}>
          {driver.fastestLaps} fastest laps
          </span>
        )}
        </div>
        </td>
        <td className="text-center stat-col">{driver.races}</td>
        <td className={`text-center stat-col ${isTopWins ? "fastest-time" : ""}`}>
        {driver.wins}
        </td>
        <td className={`text-center stat-col ${isTopQuals ? "fastest-time" : ""}`}>
        {driver.bestQuals}
        </td>
        <td className={`text-center stat-col ${isTopFastestLaps ? "fastest-time" : ""}`}>
        {driver.fastestLaps}
        </td>
        <td className="points-total">{driver.points}</td>
        </tr>
      );
    })}
    </tbody>
    </table>
    </div>
    </div>
);

interface RaceCardProps {
  race: ProcessedRace;
  index: number;
}

const RaceCard = ({ race, index }: RaceCardProps) => (
  <div className="card">
  <div className="sub-header race-header">
  <span>
  Race {index + 1}: {race.trackName}<TrackFlag trackName={race.trackName} />
  </span>
  {race.date && <span className="race-date">{race.date}</span>}
  </div>
  <div className="table-wrap">
  <table>
  <thead>
  <tr>
  <th className="pos">Pos</th>
  <th>Driver</th>
  <th className="stat-col">Qual Time</th>
  <th className="stat-col">Fastest Lap</th>
  <th className="text-center">PTS</th>
  </tr>
  </thead>
  <tbody>
  {race.results.map((slot, idx) => (
    <tr key={idx} className={slot.isDNF ? "dnf" : ""}>
    <td className="pos"><span className="roundel">{slot.position}</span></td>
    <td>
    <div className="driver-name">{slot.driverName}</div>
    <div className="vehicle">{slot.vehicle}</div>
    <div className="driver-meta race-meta">
    <span className={slot.isFastestQual ? "fastest-time" : ""}>
    Qual {slot.qualtime || "-"}
    </span>
    <span className={slot.isFastestLap ? "fastest-time" : ""}>
    Lap {slot.bestlap || "-"}
    </span>
    </div>
    </td>
    <td className={`stat-col time ${slot.isFastestQual ? "fastest-time" : ""}`}>
    {slot.qualtime || "-"}
    </td>
    <td className={`stat-col time ${slot.isFastestLap ? "fastest-time" : ""}`}>
    {slot.bestlap || "-"}
    </td>
    <td className="text-center points-earned">
    {slot.ptsEarned > 0 ? `+${slot.ptsEarned}` : "0"}
    </td>
    </tr>
  ))}
  </tbody>
  </table>
  </div>
  </div>
);

// --- Track Records View Component ---

type TrackRecordsViewMode = "drivers" | "laps";

interface TrackRecordsViewProps {
  trackLeaderboards: TrackLeaderboard[];
  lapLeaderboards: TrackLeaderboard[];
  view: TrackRecordsViewMode;
  onViewChange: (view: TrackRecordsViewMode) => void;
}

const TrackRecordsView = ({
  trackLeaderboards,
  lapLeaderboards,
  view,
  onViewChange,
}: TrackRecordsViewProps) => {
  const leaderboards =
    view === "laps" ? lapLeaderboards : trackLeaderboards;

  // Count how many places in the current top-5 tables each driver holds. In
  // "laps" mode one driver can take several places on the same track.
  const recordHolders = useMemo(() => {
    const counts = new Map<string, number>();
    leaderboards.forEach(({ topLaps }) => {
      topLaps.forEach(({ driver }) => {
        counts.set(driver, (counts.get(driver) ?? 0) + 1);
      });
    });

    return [...counts.entries()]
      .map(([driver, records]) => ({ driver, records }))
      .sort((a, b) => b.records - a.records || a.driver.localeCompare(b.driver));
  }, [leaderboards]);

  return (
    <div>
    <div className="section-header">
    <h2 className="section-title">All-Time Track Records</h2>
    <div className="view-toggle" role="group" aria-label="Track record view">
    <button
    type="button"
    className={`toggle-button ${view === "drivers" ? "active" : ""}`}
    onClick={() => onViewChange("drivers")}
    aria-pressed={view === "drivers"}
    title="One best lap per driver"
    >
    Top 5 Drivers
    </button>
    <button
    type="button"
    className={`toggle-button ${view === "laps" ? "active" : ""}`}
    onClick={() => onViewChange("laps")}
    aria-pressed={view === "laps"}
    title="The five fastest laps, even from the same driver"
    >
    Top 5 Laps
    </button>
    </div>
    </div>
    <div className="card record-summary">
    <div className="sub-header">
    Record Holders · {view === "laps" ? "Top 5 Laps" : "Top 5 Drivers"}
    </div>
    <div className="table-wrap">
    <table>
    <thead>
    <tr>
    <th className="pos">#</th>
    <th>Driver</th>
    <th className="text-center">Records</th>
    </tr>
    </thead>
    <tbody>
    {recordHolders.map((holder, idx) => {
      const pos = idx + 1;
      const posClass = pos === 1 ? "p1" : pos === 2 ? "p2" : pos === 3 ? "p3" : "";
      return (
        <tr key={holder.driver}>
        <td className={`pos ${posClass}`}>
        <span className="roundel">{pos}</span>
        </td>
        <td>
        <div className="driver-name">{holder.driver}</div>
        </td>
        <td className="text-center record-count">{holder.records}</td>
        </tr>
      );
    })}
    </tbody>
    </table>
    </div>
    </div>
    <div className="race-grid">
    {leaderboards.map((lb) => (
      <div key={lb.trackName} className="card">
      <div className="sub-header">
      {lb.trackName}<TrackFlag trackName={lb.trackName} />
      </div>
      <div className="table-wrap">
      <table>
      <thead>
      <tr>
      <th className="pos">#</th>
      <th>Driver & Car</th>
      <th className="text-center">Lap Time</th>
      <th className="text-center">Date</th>
      </tr>
      </thead>
      <tbody>
      {lb.topLaps.map((record, idx) => {
        const pos = idx + 1;
        const posClass = pos === 1 ? "p1" : pos === 2 ? "p2" : pos === 3 ? "p3" : "";
        return (
          <tr key={`${record.driver}-${record.bestlap}-${idx}`}>
          <td className={`pos ${posClass}`}>
          <span className="roundel">{pos}</span>
          </td>
          <td>
          <div className="driver-name">{record.driver}</div>
          <div className="vehicle">{record.vehicle}</div>
          </td>
          <td className="text-center time fastest-time">
          {record.bestlap}
          </td>
          <td className="text-center date-cell">
          {record.date || "-"}
          </td>
          </tr>
        );
      })}
      </tbody>
      </table>
      </div>
      </div>
    ))}
    </div>
    </div>
  );
};

// --- Main App Component ---

export default function App() {
  const [races, setRaces] = useState<RawRace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const isChampionship = useMatch("/") !== null;

  useEffect(() => {
    const fetchRaces = async () => {
      try {
        const response = await fetch(`/race_results.tsv?t=${Date.now()}`);
        if (!response.ok) throw new Error("File not found");
        const data = parseTsv(await response.text());
        setRaces(data);
        setError(null);
      } catch {
        setError("Error loading race_results.tsv. Ensure it is placed in the public/ folder.");
      }
    };

    fetchRaces();
    const intervalId = setInterval(fetchRaces, 3000);
    return () => clearInterval(intervalId);
  }, []);

  // Extract unique dates for the dropdown
  const availableDates = useMemo(() => {
    const dates = Array.from(new Set(races.map((r) => r.date).filter(Boolean) as string[]));
    return dates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  }, [races]);

  // The URL is the single source of truth for the date filter.
  const dateParam = searchParams.get("date");
  const selectedDate =
    dateParam && availableDates.includes(dateParam) ? dateParam : "All";

  // The Track Records toggle lives in the URL too; drivers is the default.
  const recordView: TrackRecordsViewMode =
    searchParams.get("view") === "laps" ? "laps" : "drivers";

  const setRecordView = (view: TrackRecordsViewMode) => {
    const next = new URLSearchParams(searchParams);
    if (view === "laps") {
      next.set("view", "laps");
    } else {
      next.delete("view");
    }
    setSearchParams(next);
  };

  // Once results have loaded, drop an unknown date param so the URL matches the view.
  useEffect(() => {
    if (races.length > 0 && dateParam && !availableDates.includes(dateParam)) {
      const next = new URLSearchParams(searchParams);
      next.delete("date");
      setSearchParams(next, { replace: true });
    }
  }, [races.length, dateParam, availableDates, searchParams, setSearchParams]);

  // Carry the filters across tab switches so they survive navigation.
  const routeQuery = new URLSearchParams();
  if (selectedDate !== "All") routeQuery.set("date", selectedDate);
  if (recordView === "laps") routeQuery.set("view", "laps");
  const queryString = routeQuery.toString();
  const championshipPath = `/${queryString ? `?${queryString}` : ""}`;
  const recordsPath = `/track_records${queryString ? `?${queryString}` : ""}`;

  // Filter races based on selected date
  const filteredRaces = useMemo(() => {
    if (selectedDate === "All") return races;
    return races.filter((r) => r.date === selectedDate);
  }, [races, selectedDate]);

  // Process overall championship & race history
  const {
    championship,
    processedRaces,
    maxWins,
    maxBestQuals,
    maxFastestLaps,
    positionChanges,
  } = useMemo(() => {
    const pRaces = filteredRaces.map(processRace);
    const champList = computeChampionship(pRaces);

    // The baseline is the table as it looked before the latest result: the
    // overall view (spanning several events) compares against the end of the
    // previous event, while an event view compares against the previous race
    // of that event, so double-headers still show their per-race movement.
    const latestDate = filteredRaces[filteredRaces.length - 1]?.date;
    const eventCount = new Set(filteredRaces.map((race) => race.date)).size;
    const baselineRaces =
      eventCount > 1
        ? filteredRaces.filter((race) => race.date !== latestDate)
        : filteredRaces.slice(0, -1);
    const baseline = computeChampionship(baselineRaces.map(processRace));
    const previousPositions = new Map<string, number>(
      baseline.map((driver, idx): [string, number] => [driver.name, idx + 1])
    );
    const changes = new Map<string, number | null>();
    champList.forEach((driver, idx) => {
      const previousPos = previousPositions.get(driver.name);
      changes.set(
        driver.name,
        previousPos === undefined ? null : previousPos - (idx + 1)
      );
    });

    return {
      championship: champList,
      processedRaces: pRaces,
      maxWins: Math.max(0, ...champList.map((d) => d.wins)),
      maxBestQuals: Math.max(0, ...champList.map((d) => d.bestQuals)),
      maxFastestLaps: Math.max(0, ...champList.map((d) => d.fastestLaps)),
      positionChanges: changes,
    };
  }, [filteredRaces]);

  // All-Time Track Leaderboards: one best lap per driver, and every lap.
  const { trackLeaderboards, lapLeaderboards } = useMemo(() => {
    // Collect every recorded fastest lap per track. A driver appears once per
    // race, so the same driver can fill several rows in the all-laps view.
    const trackMap: Record<string, TrackLapRecord[]> = {};

    races.forEach((race) => {
      const trackName = race.track || "Unknown Track";
      if (!trackMap[trackName]) trackMap[trackName] = [];

      race.standings.forEach((slot) => {
        if (!slot.driver || !slot.bestlap) return;
        const lapMs = raceTimeToMs(slot.bestlap);
        if (lapMs === Infinity) return;

        trackMap[trackName].push({
          driver: slot.driver,
          vehicle: slot.vehicle || "Unknown",
          bestlap: slot.bestlap,
          lapMs,
          date: race.date,
        });
      });
    });

    const bestPerDriver = (laps: TrackLapRecord[]): TrackLapRecord[] => {
      const bestByDriver: Record<string, TrackLapRecord> = {};
      laps.forEach((lap) => {
        const current = bestByDriver[lap.driver];
        if (!current || lap.lapMs < current.lapMs) {
          bestByDriver[lap.driver] = lap;
        }
      });
      return Object.values(bestByDriver).sort((a, b) => a.lapMs - b.lapMs);
    };

    const allLaps = (laps: TrackLapRecord[]): TrackLapRecord[] =>
      [...laps].sort((a, b) => a.lapMs - b.lapMs);

    const toLeaderboards = (
      pick: (laps: TrackLapRecord[]) => TrackLapRecord[]
    ): TrackLeaderboard[] =>
      Object.entries(trackMap).map(([trackName, laps]) => ({
        trackName,
        topLaps: pick(laps).slice(0, 5),
      }));

    return {
      trackLeaderboards: toLeaderboards(bestPerDriver),
      lapLeaderboards: toLeaderboards(allLaps),
    };
  }, [races]);

  return (
    <div className="app-container">
    {error && <div className="error-banner">{error}</div>}

    {/* Header Navigation & Filters Bar */}
    <div className="top-bar">

    {/* Navigation Tabs */}
    <div className="nav-tabs">
    <NavLink
    to={championshipPath}
    end
    className={({ isActive }) => `tab ${isActive ? "active" : ""}`}
    >
    Championship & Races
    </NavLink>
    <NavLink
    to={recordsPath}
    className={({ isActive }) => `tab ${isActive ? "active" : ""}`}
    >
    Track Records
    </NavLink>
    </div>

    {/* Date Filter Dropdown (Only visible on Championship route) */}
    {isChampionship && (
      <div className="filter-bar">
      <label htmlFor="date-filter" className="date-label">
      Filter by Date:
      </label>
      <select
      id="date-filter"
      className="date-select"
      value={selectedDate}
      onChange={(e) => {
        const value = e.target.value;
        const next = new URLSearchParams(searchParams);
        if (value === "All") {
          next.delete("date");
        } else {
          next.set("date", value);
        }
        setSearchParams(next);
      }}
      >
      <option value="All">All Dates / Overall</option>
      {availableDates.map((date) => (
        <option key={date} value={date}>
        {date}
        </option>
      ))}
      </select>
      </div>
    )}
    </div>

    {/* Main Route Content */}
    <Routes>
    <Route
    path="/"
    element={
      <>
      <ChampionshipTable
      championship={championship}
      raceCount={filteredRaces.length}
      maxWins={maxWins}
      maxBestQuals={maxBestQuals}
      maxFastestLaps={maxFastestLaps}
      selectedDate={selectedDate}
      positionChanges={positionChanges}
      />

      <h2 className="section-title">Race History</h2>
      <div className="race-grid">
      {processedRaces.map((race, index) => (
        <RaceCard key={index} race={race} index={index} />
      ))}
      </div>
      </>
    }
    />
    <Route
    path="/track_records"
    element={
      <TrackRecordsView
      trackLeaderboards={trackLeaderboards}
      lapLeaderboards={lapLeaderboards}
      view={recordView}
      onViewChange={setRecordView}
      />
    }
    />
    <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </div>
  );
}
