const { useState, useEffect, useCallback, useRef } = React;

// Utils
function formatDuration(ms) {
  if (!ms) return '0:00';
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function formatTime(date) {
  if (!date) return 'Never';
  return date.toLocaleTimeString();
}

// API functions
async function fetchRealtimeUpdates() {
  try {
    const response = await fetch('/api/playlist/realtime-updates');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    return response.json();
  } catch (error) {
    console.error('Failed to fetch realtime updates:', error);
    throw error;
  }
}

async function triggerPlaylistUpdate() {
  try {
    const response = await fetch('/api/playlist/update', { 
      method: 'POST' 
    });
    const result = await response.json();
    
    if (!response.ok) {
      throw new Error(result.error || 'Update failed');
    }
    
    return result;
  } catch (error) {
    console.error('Failed to trigger playlist update:', error);
    throw error;
  }
}

// S3 URL Generator function
const generateS3Url = async (song) => {
  if (!song || !song.title || !song.id) return null;
  
  console.log(`Attempting to find audio for: ${song.title} (ID: ${song.id})`);
  
  // Try SoundCloud streaming URL first if available
  if (song.url) {
    try {
      // Convert SoundCloud URL to stream URL format
      const trackId = song.id;
      const streamUrl = `https://api.soundcloud.com/tracks/${trackId}/stream?client_id=YOUR_CLIENT_ID`;
      
      // Note: You'll need to get a SoundCloud API client ID
      // This is a temporary workaround
      
      console.log(`Trying SoundCloud stream URL for track ${trackId}`);
      return streamUrl;
    } catch (error) {
      console.log('SoundCloud stream URL failed, trying alternatives...');
    }
  }
  
  // If S3 bucket doesn't work, we'll use the SoundCloud embed as fallback
  // Create a fallback player using SoundCloud iframe
  return null;
};

// Inline Audio Player Component
function InlineAudioPlayer({ audioUrl, songTitle, onClose, onDownload, song }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // Progress bar update interval
  const progressIntervalRef = useRef(null);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;

    const updateTime = () => {
      setCurrentTime(audio.currentTime);
    };

    const updateDuration = () => {
      setDuration(audio.duration);
      setIsLoaded(true);
      setIsLoading(false);
    };

    const handleEnd = () => {
      setIsPlaying(false);
      setCurrentTime(0);
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };

    const handleLoadStart = () => {
      setIsLoading(true);
      setHasError(false);
      setIsLoaded(false);
    };

    const handleCanPlay = () => {
      setIsLoading(false);
      setIsLoaded(true);
    };

    const handleError = (e) => {
      console.error('Audio error:', e);
      setIsLoading(false);
      setHasError(true);
      setIsLoaded(false);
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };

    // Reset state when audioUrl changes
    setIsPlaying(false);
    setCurrentTime(0);
    setIsLoading(true);
    setHasError(false);
    setIsLoaded(false);

    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('ended', handleEnd);
    audio.addEventListener('loadstart', handleLoadStart);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('error', handleError);

    // Load the audio
    audio.load();

    return () => {
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('ended', handleEnd);
      audio.removeEventListener('loadstart', handleLoadStart);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('error', handleError);
      
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };
  }, [audioUrl]);

  // Set up progress updates when playing
  useEffect(() => {
    if (isPlaying) {
      progressIntervalRef.current = setInterval(() => {
        if (audioRef.current) {
          setCurrentTime(audioRef.current.currentTime);
        }
      }, 100);
    } else {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    }

    return () => {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
    };
  }, [isPlaying]);

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio || !isLoaded) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().catch(error => {
        console.error('Playback failed:', error);
        setHasError(true);
        setIsPlaying(false);
      });
      setIsPlaying(true);
    }
  };

  const handleSeek = (e) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;

    const newTime = parseFloat(e.target.value);
    audio.currentTime = newTime;
    setCurrentTime(newTime);
  };

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (audioRef.current) {
      audioRef.current.volume = newVolume;
    }
  };

  const handleDownloadClick = () => {
    if (onDownload && song) {
      onDownload(song);
    }
  };

  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="inline-audio-player">
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        style={{ display: 'none' }}
        crossOrigin="anonymous"
      />
      
      <div className="audio-controls-row">
        {/* Play/Pause Button */}
        <button
          onClick={togglePlayPause}
          disabled={isLoading || hasError || !isLoaded}
          className="audio-play-btn"
          title={hasError ? 'Playback Error' : (isPlaying ? 'Pause' : 'Play')}
        >
          {hasError ? 'Error' : 
           isLoading ? 'Loading' : 
           !isLoaded ? 'Load' :
           isPlaying ? '⏸' : '▶'}
        </button>

        {/* Progress Bar */}
        <div className="audio-progress-container">
          <div className="audio-time-display">
            <span className="audio-time-text">{formatTime(currentTime)}</span>
            <input
              type="range"
              min="0"
              max={duration || 0}
              value={currentTime}
              onChange={handleSeek}
              disabled={!duration || hasError || !isLoaded}
              className="audio-progress-slider"
            />
            <span className="audio-time-text">{formatTime(duration)}</span>
          </div>
        </div>

        {/* Volume Control */}
        <div className="volume-control-container">
          <span className="volume-icon">Vol:</span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={volume}
            onChange={handleVolumeChange}
            disabled={hasError || !isLoaded}
            className="volume-slider"
          />
        </div>

        {/* Download Button */}
        <button
          onClick={handleDownloadClick}
          className="audio-download-btn"
          title="Download this song"
          disabled={!isLoaded || hasError}
        >
          Download
        </button>

        {/* Close Button */}
        <button
          onClick={onClose}
          className="audio-close-btn"
          title="Close player"
        >
          X
        </button>
      </div>

      {/* Song Title */}
      <div className="audio-song-title">
        Now Playing: <strong>{songTitle}</strong>
      </div>

      {/* Status Messages */}
      {isLoading && (
        <div className="audio-status-message">
          Loading audio...
        </div>
      )}
      {hasError && (
        <div className="audio-error-message">
          Failed to load audio. The file may not be available or accessible.
        </div>
      )}
      {!isLoading && !hasError && !isLoaded && (
        <div className="audio-status-message">
          Click play to load audio
        </div>
      )}
    </div>
  );
}

// Search Component
function SearchBar({ searchQuery, onSearchChange, resultsCount, totalCount }) {
  return (
    <div className="search-container">
      <div className="search-inner">
        <div className="search-input-container">
          <input
            type="text"
            placeholder="Search songs by title, artist, username, or genre..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="search-input"
          />
        </div>
        
        <div className="search-results">
          {searchQuery ? (
            <span>Found <strong>{resultsCount}</strong> of <strong>{totalCount}</strong> songs</span>
          ) : (
            <span>Total: <strong>{totalCount}</strong> songs</span>
          )}
        </div>
        
        {searchQuery && (
          <button
            onClick={() => onSearchChange('')}
            className="clear-search-btn"
          >
            Clear Search
          </button>
        )}
      </div>
    </div>
  );
}

// Pagination Component
function Pagination({ currentPage, totalPages, onPageChange, totalItems, itemsPerPage }) {
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems);

  const getPageNumbers = () => {
    const pages = [];
    const maxVisiblePages = 5;
    
    let startPage = Math.max(1, currentPage - Math.floor(maxVisiblePages / 2));
    let endPage = Math.min(totalPages, startPage + maxVisiblePages - 1);
    
    if (endPage - startPage + 1 < maxVisiblePages) {
      startPage = Math.max(1, endPage - maxVisiblePages + 1);
    }
    
    for (let i = startPage; i <= endPage; i++) {
      pages.push(i);
    }
    
    return pages;
  };

  return (
    <div className="pagination-container">
      <div className="pagination-info">
        Showing <strong>{startItem}-{endItem}</strong> of <strong>{totalItems}</strong> songs
      </div>
      
      <div className="pagination-controls">
        <button
          onClick={() => onPageChange(1)}
          disabled={currentPage === 1}
          className="pagination-btn"
        >
          First
        </button>
        
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="pagination-btn"
        >
          Previous
        </button>
        
        <div className="pagination-pages">
          {getPageNumbers().map(page => (
            <button
              key={page}
              onClick={() => onPageChange(page)}
              className={`page-btn ${currentPage === page ? 'active' : ''}`}
            >
              {page}
            </button>
          ))}
        </div>
        
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="pagination-btn"
        >
          Next
        </button>
        
        <button
          onClick={() => onPageChange(totalPages)}
          disabled={currentPage === totalPages}
          className="pagination-btn"
        >
          Last
        </button>
      </div>
      
      <div className="pagination-status">
        Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
      </div>
    </div>
  );
}

// Custom Hook
function usePlaylistData() {
  const [songs, setSongs] = useState([]);
  const [allSongs, setAllSongs] = useState([]);
  const [removedSongs, setRemovedSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);

  const fetchAllData = useCallback(async () => {
    try {
      setError(null);
      const data = await fetchRealtimeUpdates();
      
      setSongs(data.current || []);
      setAllSongs(data.all || []);
      setRemovedSongs(data.removed || []);
      setLastUpdate(new Date());
      return data;
    } catch (error) {
      console.error('Error fetching songs:', error);
      setError(`Failed to load data: ${error.message}`);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  const handleManualUpdate = useCallback(async () => {
    setUpdating(true);
    setError(null);
    try {
      await triggerPlaylistUpdate();
      console.log('Manual update successful');
      
      setTimeout(async () => {
        await fetchAllData();
      }, 2000);
      
    } catch (error) {
      console.error('Update failed:', error);
      setError(`Update failed: ${error.message}`);
    } finally {
      setUpdating(false);
    }
  }, [fetchAllData]);

  const refreshData = useCallback(async () => {
    try {
      await fetchAllData();
    } catch (error) {
      console.error('Refresh failed:', error);
    }
  }, [fetchAllData]);

  useEffect(() => {
    let isSubscribed = true;
    let refreshInterval;

    const initializeData = async () => {
      try {
        if (isSubscribed) {
          await fetchAllData();
          
          refreshInterval = setInterval(async () => {
            if (isSubscribed) {
              try {
                await fetchAllData();
                console.log('Auto-refresh completed');
              } catch (err) {
                console.error('Auto-refresh failed:', err);
              }
            }
          }, 30000);
        }
      } catch (error) {
        console.error('Initial data loading failed:', error);
      }
    };

    initializeData();

    return () => {
      isSubscribed = false;
      if (refreshInterval) {
        clearInterval(refreshInterval);
      }
    };
  }, [fetchAllData]);

  return {
    songs,
    allSongs,
    removedSongs,
    loading,
    updating,
    error,
    lastUpdate,
    fetchAllData: refreshData,
    handleManualUpdate
  };
}

// Components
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

function ControlPanel({ onUpdate, onRefresh, updating }) {
  return (
    <div style={{display: 'flex', gap: '10px', flexWrap: 'wrap'}}>
      <button 
        className="update-btn" 
        onClick={onUpdate} 
        disabled={updating}
        title="Force immediate update from SoundCloud"
      >
        {updating ? 'UPDATING...' : 'UPDATE NOW'}
      </button>
      
      <button 
        className="update-btn"
        onClick={onRefresh}
        title="Refresh data from server"
        style={{background: 'var(--electric-violet)'}}
      >
        REFRESH
      </button>
    </div>
  );
}

function Tabs({ activeTab, setActiveTab, songs, allSongs, removedSongs }) {
  return (
    <div className="tabs-navigation">
      <button 
        className={`tab-btn ${activeTab === 'current' ? 'active' : ''}`}
        onClick={() => setActiveTab('current')}
      >
        Current Songs ({songs.length})
      </button>
      <button 
        className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
        onClick={() => setActiveTab('all')}
      >
        All Songs ({allSongs.length})
      </button>
      <button 
        className={`tab-btn ${activeTab === 'removed' ? 'active' : ''}`}
        onClick={() => setActiveTab('removed')}
      >
        Removed Songs ({removedSongs.length})
      </button>
    </div>
  );
}

// SongTable Component - Emojis removed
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
                      {playingSongId === song.id ? 'Close' : 'Open'}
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

function ErrorDisplay({ error, onRetry }) {
  if (!error) return null;

  return (
    <div className="error-state">
      <strong>System Alert</strong>
      {error}
      <button 
        onClick={onRetry}
        style={{
          marginLeft: '10px',
          padding: '5px 10px',
          background: 'var(--electric-violet)',
          border: 'none',
          borderRadius: '5px',
          color: 'white',
          cursor: 'pointer'
        }}
      >
        Retry
      </button>
    </div>
  );
}

// Main App Component
function App() {
  const [activeTab, setActiveTab] = useState('current');
  const [playingSongId, setPlayingSongId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const itemsPerPage = 50;
  
  const {
    songs,
    allSongs,
    removedSongs,
    loading,
    updating,
    error,
    lastUpdate,
    fetchAllData,
    handleManualUpdate
  } = usePlaylistData();

  // Download handler function
  const handleDownload = async (song) => {
    setDownloading(true);
    try {
      const s3Url = await generateS3Url(song);
      
      if (!s3Url) {
        alert('No audio file found for this song in S3 bucket');
        return;
      }
      
      const link = document.createElement('a');
      link.href = s3Url;
      
      let fileExtension = 'mp4';
      if (s3Url.includes('.opus')) fileExtension = 'opus';
      else if (s3Url.includes('.m4a')) fileExtension = 'm4a';
      else if (s3Url.includes('.mp3')) fileExtension = 'mp3';
      
      link.download = `${song.title} - ${song.author?.name || 'Unknown'}.${fileExtension}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      console.log(`Downloading: ${s3Url}`);
      
    } catch (error) {
      console.error('Download failed:', error);
      alert('Download failed. The file might not exist in S3 bucket or there might be permission issues.');
    } finally {
      setDownloading(false);
    }
  };
  
  const handlePlayWithFallback = async (song) => {
    setPlaying(true);
    try {
      if (playingSongId === song.id) {
        setPlayingSongId(null);
        setPlaying(false);
        return;
      }
  
      // Try to get audio URL
      const audioUrl = await generateS3Url(song);
      
      if (!audioUrl) {
        // Fallback: Use SoundCloud embed
        alert('Audio file not available. You can listen to the song on SoundCloud by clicking the link below.');
        window.open(song.url || `https://soundcloud.com/track/${song.id}`, '_blank');
        return;
      }
      
      // Set the audio URL on the song and set as playing
      song.audioUrl = audioUrl;
      setPlayingSongId(song.id);
      
    } catch (error) {
      console.error('Play failed:', error);
      alert('Cannot play song directly. You can listen to it on SoundCloud by clicking the link below.');
      if (song.url) {
        window.open(song.url, '_blank');
      }
    } finally {
      setPlaying(false);
    }
  };

  // Play handler function
  const handlePlay = async (song) => {
    setPlaying(true);
    try {
      // If clicking the same song, toggle play/pause
      if (playingSongId === song.id) {
        setPlayingSongId(null);
        setPlaying(false);
        return;
      }

      const s3Url = await generateS3Url(song);
      
      if (!s3Url) {
        alert('No audio file found for this song in S3 bucket');
        return;
      }
      
      // Set the audio URL on the song and set as playing
      song.audioUrl = s3Url;
      setPlayingSongId(song.id);
      
    } catch (error) {
      console.error('Play failed:', error);
      alert('Cannot play song. The file might not exist in S3 bucket or there might be permission issues.');
    } finally {
      setPlaying(false);
    }
  };

  // Close player handler
  const handleClosePlayer = (songId) => {
    if (playingSongId === songId) {
      setPlayingSongId(null);
    }
  };

  // Get current tab data
  const getCurrentTabData = () => {
    switch (activeTab) {
      case 'current': return songs;
      case 'all': return allSongs;
      case 'removed': return removedSongs;
      default: return songs;
    }
  };

  // Filter songs based on search query
  const filterSongs = (songsList) => {
    if (!searchQuery.trim()) return songsList;
    
    const query = searchQuery.toLowerCase();
    return songsList.filter(song => 
      song.title?.toLowerCase().includes(query) ||
      song.author?.name?.toLowerCase().includes(query) ||
      song.author?.username?.toLowerCase().includes(query) ||
      song.genre?.toLowerCase().includes(query)
    );
  };

  // Get paginated songs
  const getPaginatedSongs = () => {
    const tabData = getCurrentTabData();
    const filteredSongs = filterSongs(tabData);
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredSongs.slice(startIndex, endIndex);
  };

  // Reset to page 1 when tab or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchQuery]);

  const handleSearchChange = (query) => {
    setSearchQuery(query);
  };

  const handlePageChange = (page) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const currentTabData = getCurrentTabData();
  const filteredSongs = filterSongs(currentTabData);
  const totalPages = Math.ceil(filteredSongs.length / itemsPerPage);
  const paginatedSongs = getPaginatedSongs();

  if (loading) {
    return (
      <div className="uzi-tracker-app">
        <div className="loading">
          <h2>UziTrackerDB</h2>
          <p>Loading your SoundCloud playlist data from MongoDB...</p>
          <div style={{
            width: '100%',
            height: '4px',
            backgroundColor: 'var(--deep-plum)',
            borderRadius: '2px',
            overflow: 'hidden',
            marginTop: '20px'
          }}>
            <div style={{
              width: '50%',
              height: '100%',
              backgroundColor: 'var(--neon-magenta)',
              animation: 'loading 2s ease-in-out infinite'
            }}></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="uzi-tracker-app">
      <header className="app-header">
        <h1 className="app-title">UziTrackerDB</h1>
        <p className="app-subtitle">Real-time SoundCloud Playlist Tracker</p>
        <div style={{
          fontSize: '0.9rem',
          color: 'var(--cloud-lavender)',
          marginTop: '10px'
        }}>
          <span>Auto-updates every 30 seconds | Search & Pagination | Inline Audio Player | Download from AWS</span>
        </div>
      </header>

      <ErrorDisplay error={error} onRetry={fetchAllData} />

      <div className="app-controls">
        <Stats 
          songs={songs}
          allSongs={allSongs}
          removedSongs={removedSongs}
          lastUpdate={lastUpdate}
        />
        <ControlPanel 
          onUpdate={handleManualUpdate}
          onRefresh={fetchAllData}
          updating={updating}
        />
      </div>

      <Tabs 
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        songs={songs}
        allSongs={allSongs}
        removedSongs={removedSongs}
      />

      <SearchBar 
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        resultsCount={filteredSongs.length}
        totalCount={currentTabData.length}
      />

      <div className="table-container">
        <SongTable 
          songList={paginatedSongs} 
          showStatus={activeTab === 'all'}
          currentSongs={songs}
          removedSongs={removedSongs}
          onPlay={handlePlay}
          onDownload={handleDownload}
          playingSongId={playingSongId}
          onClosePlayer={handleClosePlayer}
        />
      </div>

      {filteredSongs.length > itemsPerPage && (
        <Pagination 
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={handlePageChange}
          totalItems={filteredSongs.length}
          itemsPerPage={itemsPerPage}
        />
      )}

      <div className="last-update">
        <p>
          <strong>Last Update:</strong> {formatTime(lastUpdate)} | 
          <strong> Auto-Refresh:</strong> Every 30 seconds | 
          <strong> Status:</strong> {updating ? 'Updating...' : 'Active'} |
          {downloading && <strong> Downloading...</strong>}
          {playing && <strong> Loading audio...</strong>}
          <strong> Page:</strong> {currentPage} of {totalPages} |
          <strong> Showing:</strong> {paginatedSongs.length} songs
        </p>
      </div>
    </div>
  );
}

// Render the app
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);
