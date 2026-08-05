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
  racetime: string | null;
  bestlap: string | null;
}

interface RawRace {
  date?: string; // Added date field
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

interface ProcessedResult extends RawSlot {
  driverName: string;
  vehicle: string;
  isDNF: boolean;
  position: number | string;
  ptsEarned: number;
  isFastestQual: boolean;
  isFastestLap: boolean;
  isFastestRaceTime: boolean;
}

interface ProcessedRace {
  date?: string; // Added date to processed race
  trackName: string;
  results: ProcessedResult[];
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

const extractTrackName = (fullPath: string): string => {
  if (!fullPath) return "Unknown Track";
  const parts = fullPath.split("\\");
  return parts.length >= 2 ? parts[parts.length - 2] : fullPath;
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
  <th>Race Time</th>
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
    <td className={slot.isFastestRaceTime ? "fastest-time" : ""}>
    {slot.racetime || "DNF"}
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

// --- Main App Component ---

export default function App() {
  const [races, setRaces] = useState<RawRace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("All");

  useEffect(() => {
    const fetchRaces = async () => {
      try {
        const response = await fetch(`/race_results.json?t=${Date.now()}`);
        if (!response.ok) throw new Error("File not found");
        const data: RawRace[] = await response.json();
        setRaces(data);
        setError(null);
      } catch (err) {
        setError("Error loading race_results.json. Ensure it is placed in the public/ folder.");
      }
    };

    fetchRaces();
    const intervalId = setInterval(fetchRaces, 3000);
    return () => clearInterval(intervalId);
  }, []);

  // Extract unique dates for the dropdown, sorting newest first
  const availableDates = useMemo(() => {
    const dates = Array.from(new Set(races.map((r) => r.date).filter(Boolean) as string[]));
    return dates.sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
  }, [races]);

  // Filter races based on the selected date
  const filteredRaces = useMemo(() => {
    if (selectedDate === "All") return races;
    return races.filter((r) => r.date === selectedDate);
  }, [races, selectedDate]);

  // Process ONLY the filtered races
  const { championship, processedRaces, maxWins, maxBestQuals, maxFastestLaps } =
  useMemo(() => {
    const driversMap: Record<string, DriverStats> = {};
    const pRaces: ProcessedRace[] = [];

    filteredRaces.forEach((race) => {
      // Find fastest qualifying time for this race
      const qualTimesMs = race.standings
      .map((s) => raceTimeToMs(s.qualtime))
      .filter((ms) => ms < Infinity);
      const minQualTimeMs = qualTimesMs.length > 0 ? Math.min(...qualTimesMs) : Infinity;

      // Find fastest lap time for this race
      const bestLapTimesMs = race.standings
      .map((s) => raceTimeToMs(s.bestlap))
      .filter((ms) => ms < Infinity);
      const minBestLapTimeMs =
      bestLapTimesMs.length > 0 ? Math.min(...bestLapTimesMs) : Infinity;

      // Find fastest total race time for this race
      const raceTimesMs = race.standings
      .map((s) => raceTimeToMs(s.racetime))
      .filter((ms) => ms < Infinity);
      const minRaceTimeMs = raceTimesMs.length > 0 ? Math.min(...raceTimesMs) : Infinity;

      const standings = [...race.standings].sort(
        (a, b) => raceTimeToMs(a.racetime) - raceTimeToMs(b.racetime)
      );

      let position = 1;
      const raceResults: ProcessedResult[] = [];

      standings.forEach((slot) => {
        const driverName = slot.driver || "Unknown";
        const vehicle = slot.vehicle || "Unknown";
        const isDNF = !slot.racetime || slot.racetime.toUpperCase() === "DNF";

        const slotQualMs = raceTimeToMs(slot.qualtime);
        const isFastestQual = slotQualMs === minQualTimeMs && minQualTimeMs !== Infinity;

        const slotBestLapMs = raceTimeToMs(slot.bestlap);
        const isFastestLap =
        slotBestLapMs === minBestLapTimeMs && minBestLapTimeMs !== Infinity;

        const slotRaceMs = raceTimeToMs(slot.racetime);
        const isFastestRaceTime =
        slotRaceMs === minRaceTimeMs && minRaceTimeMs !== Infinity;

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

        if (!isDNF) {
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
          position: isDNF ? "-" : position,
          ptsEarned,
          isFastestQual,
          isFastestLap,
          isFastestRaceTime,
        });

        if (!isDNF) position++;
      });

        pRaces.push({
          date: race.date,
          trackName: extractTrackName(race.track),
                    results: raceResults,
        });
    });

    const champList = Object.values(driversMap).sort(
      (a, b) => b.points - a.points || b.wins - a.wins
    );

    const topWins = Math.max(0, ...champList.map((d) => d.wins));
    const topQuals = Math.max(0, ...champList.map((d) => d.bestQuals));
    const topFastestLaps = Math.max(0, ...champList.map((d) => d.fastestLaps));

    return {
      championship: champList,
      processedRaces: pRaces,
      maxWins: topWins,
      maxBestQuals: topQuals,
      maxFastestLaps: topFastestLaps,
    };
  }, [filteredRaces]);

  return (
    <div className="app-container">
    {error && <div className="error-banner">{error}</div>}

    {/* Date Filter Dropdown */}
    <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "10px", marginBottom: "-1rem" }}>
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
    </div>
  );
}
