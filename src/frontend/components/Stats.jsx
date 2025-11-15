import { formatTime } from '../utils/formatters';

function Stats({ songs, allSongs, removedSongs, lastUpdate }) {
  return (
    <div className="stats-display">
      <div className="stat-item">
        <div className="stat-number">{songs.length}</div>
        <div className="stat-label">Current</div>
      </div>
      <div className="stat-item">
        <div className="stat-number">{allSongs.length}</div>
        <div className="stat-label">All Time</div>
      </div>
      <div className="stat-item">
        <div className="stat-number">{removedSongs.length}</div>
        <div className="stat-label">Removed</div>
      </div>
      <div className="stat-item">
        <div className="stat-label">Last Refresh</div>
        <div className="stat-number" style={{fontSize: '0.9rem'}}>
          {formatTime(lastUpdate)}
        </div>
      </div>
    </div>
  );
}

export default Stats;