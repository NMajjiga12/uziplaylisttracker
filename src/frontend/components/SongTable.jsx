const { useState } = React;

function SongTable({ 
  songList, 
  showStatus = false, 
  currentSongs = [], 
  removedSongs = [],
  onPlay,
  onDownload,
  playingSongId,
  onClosePlayer
}) {
  const formatDuration = (ms) => {
    if (!ms) return '0:00';
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  if (songList.length === 0) {
    return (
      <div className="empty-state">
        <h3>No Songs Found</h3>
        <p>No songs available in this category</p>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', minHeight: '50px' }}>
      <table className="songs-table">
        <thead>
          <tr>
            <th>Title</th>
            <th>Artist</th>
            <th>Username</th>
            <th>Duration</th>
            {showStatus && <th>Status</th>}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {songList.map((song, index) => (
            <React.Fragment key={song.id}>
              <tr>
                <td>
                  <div className="song-title" title={song.title}>
                    {song.title || 'Unknown Title'}
                  </div>
                </td>
                <td>
                  <div className="stat">
                    {song.author ? song.author.name : 'Unknown Artist'}
                  </div>
                </td>
                <td>
                  <div className="stat">
                    {song.author && song.author.username ? 
                      `@${song.author.username}` : 'Unknown User'
                    }
                  </div>
                </td>
                <td className="song-duration">{formatDuration(song.duration)}</td>
                {showStatus && (
                  <td>
                    <span className={`status-badge ${
                      currentSongs.some(s => s.id === song.id) 
                        ? 'status-current' 
                        : removedSongs.some(s => s.id === song.id)
                          ? 'status-removed'
                          : 'status-all'
                    }`}>
                      {currentSongs.some(s => s.id === song.id) ? 'Current' : 
                       removedSongs.some(s => s.id === song.id) ? 'Removed' : 'Historical'}
                    </span>
                  </td>
                )}
                <td>
                  <div className="song-actions">
                    <button 
                      className="action-btn play-btn" 
                      title={playingSongId === song.id ? "Pause Song" : "Play Song"}
                      onClick={() => onPlay(song)}
                    >
                      {playingSongId === song.id ? 'Pause' : 'Play'}
                    </button>
                  </div>
                </td>
              </tr>
              {playingSongId === song.id && (
                <tr key={`${song.id}-player`}>
                  <td colSpan={showStatus ? 6 : 5} style={{ padding: '0', border: 'none' }}>
                    <InlineAudioPlayer 
                      audioUrl={song.audioUrl} 
                      songTitle={song.title}
                      onClose={() => onClosePlayer(song.id)}
                      onDownload={onDownload}
                      song={song}
                    />
                  </td>
                </tr>
              )}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default SongTable;