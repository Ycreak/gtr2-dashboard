import { useState, useEffect, useMemo } from "react";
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
  // Only present in older TSV files, which stored the total race time instead
  // of the finishing position. See derivePositionsFromRaceTimes.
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

// Older versions of keep_track_of_race_results.py put the total race time in
// column 7 and headed it "racetime". The dashboard reads columns by header name,
// so those files looked like they had no positions at all and every driver was
// scored as a DNF with zero points. A finishing position is just the rank of that
// race time within its race, so the positions can be recovered from those files
// instead of showing a silently wrong championship.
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

  // Without a position column and without the legacy race time column there is
  // nothing to rank drivers by. Say so plainly, because the alternative is a
  // championship that silently reads zero points for everybody.
  const hasPositionColumn = header.includes("position");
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

// --- Components ---

interface ChampionshipTableProps {
  championship: DriverStats[];
  raceCount: number;
  maxWins: number;
  maxBestQuals: number;
  maxFastestLaps: number;
  selectedDate: string;
}

const ChampionshipTable = ({
  championship,
  raceCount,
  maxWins,
  maxBestQuals,
  maxFastestLaps,
  selectedDate,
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
    <table>
    <thead>
    <tr>
    <th className="pos">Pos</th>
    <th>Driver</th>
    <th className="text-center">Races</th>
    <th className="text-center">Wins</th>
    <th className="text-center">Poles</th>
    <th className="text-center">Fastest Laps</th>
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
        <td className={`pos ${posClass}`}>{pos}</td>
        <td>
        <div className="driver-name">{driver.name}</div>
        </td>
        <td className="text-center">{driver.races}</td>
        <td className={`text-center ${isTopWins ? "fastest-time" : ""}`}>
        {driver.wins}
        </td>
        <td className={`text-center ${isTopQuals ? "fastest-time" : ""}`}>
        {driver.bestQuals}
        </td>
        <td className={`text-center ${isTopFastestLaps ? "fastest-time" : ""}`}>
        {driver.fastestLaps}
        </td>
        <td className="points-total">{driver.points}</td>
        </tr>
      );
    })}
    </tbody>
    </table>
    </div>
);

interface RaceCardProps {
  race: ProcessedRace;
  index: number;
}

const RaceCard = ({ race, index }: RaceCardProps) => (
  <div className="card">
  <div className="sub-header" style={{ display: 'flex', justifyContent: 'space-between' }}>
  <span>Race {index + 1}: {race.trackName}</span>
  {race.date && <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{race.date}</span>}
  </div>
  <table>
  <thead>
  <tr>
  <th className="pos">Pos</th>
  <th>Driver</th>
  <th>Qual Time</th>
  <th>Fastest Lap</th>
  <th className="text-center">PTS</th>
  </tr>
  </thead>
  <tbody>
  {race.results.map((slot, idx) => (
    <tr key={idx} className={slot.isDNF ? "dnf" : ""}>
    <td className="pos">{slot.position}</td>
    <td>
    <div className="driver-name">{slot.driverName}</div>
    <div className="vehicle">{slot.vehicle}</div>
    </td>
    <td className={slot.isFastestQual ? "fastest-time" : ""}>
    {slot.qualtime || "-"}
    </td>
    <td className={slot.isFastestLap ? "fastest-time" : ""}>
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
);

// --- Track Records View Component ---

const TrackRecordsView = ({ trackLeaderboards }: { trackLeaderboards: TrackLeaderboard[] }) => (
  <div>
  <h2 className="section-title">All-Time Track Records (Top 5 Laps)</h2>
  <div className="race-grid">
  {trackLeaderboards.map((lb) => (
    <div key={lb.trackName} className="card">
    <div className="sub-header">🏁 {lb.trackName}</div>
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
        <tr key={record.driver}>
        <td className={`pos ${posClass}`}>{pos}</td>
        <td>
        <div className="driver-name">{record.driver}</div>
        <div className="vehicle">{record.vehicle}</div>
        </td>
        <td className="text-center fastest-time" style={{ fontWeight: "bold" }}>
        {record.bestlap}
        </td>
        <td className="text-center" style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
        {record.date || "-"}
        </td>
        </tr>
      );
    })}
    </tbody>
    </table>
    </div>
  ))}
  </div>
  </div>
);

// --- Main App Component ---

export default function App() {
  const [races, setRaces] = useState<RawRace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("All");
  const [activeTab, setActiveTab] = useState<"championship" | "records">("championship");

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

  // Filter races based on selected date
  const filteredRaces = useMemo(() => {
    if (selectedDate === "All") return races;
    return races.filter((r) => r.date === selectedDate);
  }, [races, selectedDate]);

  // Process overall championship & race history
  const { championship, processedRaces, maxWins, maxBestQuals, maxFastestLaps } =
  useMemo(() => {
    const driversMap: Record<string, DriverStats> = {};
    const pRaces: ProcessedRace[] = [];

    filteredRaces.forEach((race) => {
      const qualTimesMs = race.standings.map((s) => raceTimeToMs(s.qualtime)).filter((ms) => ms < Infinity);
      const minQualTimeMs = qualTimesMs.length > 0 ? Math.min(...qualTimesMs) : Infinity;

      const bestLapTimesMs = race.standings.map((s) => raceTimeToMs(s.bestlap)).filter((ms) => ms < Infinity);
      const minBestLapTimeMs = bestLapTimesMs.length > 0 ? Math.min(...bestLapTimesMs) : Infinity;

      // Finishers in position order, then anyone who did not finish.
      const standings = [...race.standings].sort(
        (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity)
      );

      const raceResults: ProcessedResult[] = [];

      standings.forEach((slot) => {
        const driverName = slot.driver || "Unknown";
        const vehicle = slot.vehicle || "Unknown";
        const isDNF = slot.position === null;
        const position = slot.position;

        const slotQualMs = raceTimeToMs(slot.qualtime);
        const isFastestQual = slotQualMs === minQualTimeMs && minQualTimeMs !== Infinity;

        const slotBestLapMs = raceTimeToMs(slot.bestlap);
        const isFastestLap = slotBestLapMs === minBestLapTimeMs && minBestLapTimeMs !== Infinity;

        if (!driversMap[driverName]) {
          driversMap[driverName] = {
            name: driverName,
            vehicle,
            points: 0,
            wins: 0,
            races: 0,
            bestQuals: 0,
            fastestLaps: 0,
          };
        }

        driversMap[driverName].races += 1;
        driversMap[driverName].vehicle = vehicle;

        if (isFastestQual) driversMap[driverName].bestQuals += 1;
        if (isFastestLap) driversMap[driverName].fastestLaps += 1;

        let ptsEarned = 0;
        if (position !== null) {
          if (position <= POINTS_SYSTEM.length) ptsEarned += POINTS_SYSTEM[position - 1];
          if (position === 1) driversMap[driverName].wins += 1;
        }

        if (isFastestQual) ptsEarned += BONUS_POINTS_POLE;
        if (isFastestLap) ptsEarned += BONUS_POINTS_FASTEST_LAP;

        driversMap[driverName].points += ptsEarned;

        raceResults.push({
          ...slot,
          driverName,
          vehicle,
          isDNF,
          position: slot.position ?? "-",
          ptsEarned,
          isFastestQual,
          isFastestLap,
        });
      });

        pRaces.push({
          date: race.date,
          trackName: race.track || "Unknown Track",
                    results: raceResults,
        });
    });

    const champList = Object.values(driversMap).sort(
      (a, b) => b.points - a.points || b.wins - a.wins
    );

    return {
      championship: champList,
      processedRaces: pRaces,
      maxWins: Math.max(0, ...champList.map((d) => d.wins)),
          maxBestQuals: Math.max(0, ...champList.map((d) => d.bestQuals)),
          maxFastestLaps: Math.max(0, ...champList.map((d) => d.fastestLaps)),
    };
  }, [filteredRaces]);

  // Calculate All-Time Track Leaderboards (Top 5 Fastest Laps per Driver per Track)
  const trackLeaderboards = useMemo(() => {
    const trackMap: Record<string, Record<string, TrackLapRecord>> = {};

    races.forEach((race) => {
      const trackName = race.track || "Unknown Track";
      if (!trackMap[trackName]) trackMap[trackName] = {};

      race.standings.forEach((slot) => {
        if (!slot.driver || !slot.bestlap) return;
        const lapMs = raceTimeToMs(slot.bestlap);
        if (lapMs === Infinity) return;

        const currentRecord = trackMap[trackName][slot.driver];
        if (!currentRecord || lapMs < currentRecord.lapMs) {
          trackMap[trackName][slot.driver] = {
            driver: slot.driver,
            vehicle: slot.vehicle || "Unknown",
            bestlap: slot.bestlap,
            lapMs,
            date: race.date,
          };
        }
      });
    });

    return Object.entries(trackMap).map(([trackName, driversObj]) => {
      const topLaps = Object.values(driversObj)
      .sort((a, b) => a.lapMs - b.lapMs)
      .slice(0, 5); // Take top 5 fastest lap times

      return { trackName, topLaps };
    });
  }, [races]);

  return (
    <div className="app-container">
    {error && <div className="error-banner">{error}</div>}

    {/* Header Navigation & Filters Bar */}
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem", flexWrap: "wrap", gap: "10px" }}>

    {/* Navigation Tabs */}
    <div style={{ display: "flex", gap: "10px" }}>
    <button
    onClick={() => setActiveTab("championship")}
    style={{
      padding: "0.6rem 1.2rem",
      backgroundColor: activeTab === "championship" ? "var(--accent-color, #3b82f6)" : "var(--panel-bg, #1e222d)",
          color: "#fff",
          border: "none",
          borderRadius: "5px",
          fontWeight: "bold",
          cursor: "pointer",
    }}
    >
    🏆 Championship & Races
    </button>
    <button
    onClick={() => setActiveTab("records")}
    style={{
      padding: "0.6rem 1.2rem",
      backgroundColor: activeTab === "records" ? "var(--accent-color, #3b82f6)" : "var(--panel-bg, #1e222d)",
          color: "#fff",
          border: "none",
          borderRadius: "5px",
          fontWeight: "bold",
          cursor: "pointer",
    }}
    >
    ⏱️ Track Records
    </button>
    </div>

    {/* Date Filter Dropdown (Only visible on Championship Tab) */}
    {activeTab === "championship" && (
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
      <label htmlFor="date-filter" style={{ fontWeight: "bold", textTransform: "uppercase", fontSize: "0.85rem", color: "var(--text-muted)" }}>
      Filter by Date:
      </label>
      <select
      id="date-filter"
      value={selectedDate}
      onChange={(e) => setSelectedDate(e.target.value)}
      style={{
        padding: "0.5rem",
        backgroundColor: "var(--panel-bg)",
                                      color: "var(--text-main)",
                                      border: "1px solid #282c37",
                                      borderRadius: "5px",
                                      fontFamily: "inherit",
                                      fontWeight: "bold",
                                      cursor: "pointer"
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

    {/* Main Tab Content */}
    {activeTab === "championship" ? (
      <>
      <ChampionshipTable
      championship={championship}
      raceCount={filteredRaces.length}
      maxWins={maxWins}
      maxBestQuals={maxBestQuals}
      maxFastestLaps={maxFastestLaps}
      selectedDate={selectedDate}
      />

      <h2 className="section-title">Race History</h2>
      <div className="race-grid">
      {processedRaces.map((race, index) => (
        <RaceCard key={index} race={race} index={index} />
      ))}
      </div>
      </>
    ) : (
      <TrackRecordsView trackLeaderboards={trackLeaderboards} />
    )}
    </div>
  );
}
