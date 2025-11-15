const { useState, useRef, useEffect } = React;

function AudioPlayer({ audioUrl, songTitle, onClose, onDownload }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const updateTime = () => setCurrentTime(audio.currentTime);
    const updateDuration = () => {
      setDuration(audio.duration);
      setIsLoading(false);
    };
    const handleEnd = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const handleLoadStart = () => {
      setIsLoading(true);
      setHasError(false);
    };
    const handleCanPlay = () => setIsLoading(false);
    const handleError = () => {
      setIsLoading(false);
      setHasError(true);
    };

    audio.addEventListener('timeupdate', updateTime);
    audio.addEventListener('loadedmetadata', updateDuration);
    audio.addEventListener('ended', handleEnd);
    audio.addEventListener('loadstart', handleLoadStart);
    audio.addEventListener('canplay', handleCanPlay);
    audio.addEventListener('error', handleError);

    return () => {
      audio.removeEventListener('timeupdate', updateTime);
      audio.removeEventListener('loadedmetadata', updateDuration);
      audio.removeEventListener('ended', handleEnd);
      audio.removeEventListener('loadstart', handleLoadStart);
      audio.removeEventListener('canplay', handleCanPlay);
      audio.removeEventListener('error', handleError);
    };
  }, [audioUrl]);

  const handlePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
    } else {
      audio.play().catch(error => {
        console.error('Playback failed:', error);
        setHasError(true);
      });
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeekChange = (e) => {
    const seekTime = parseFloat(e.target.value);
    setCurrentTime(seekTime);
    if (audioRef.current) {
      audioRef.current.currentTime = seekTime;
    }
  };

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (audioRef.current) {
      audioRef.current.volume = newVolume;
    }
  };

  const formatTime = (seconds) => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!audioUrl) return null;

  return (
    <div style={{
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      width: '400px',
      background: 'var(--deep-plum)',
      border: '2px solid var(--neon-magenta)',
      borderRadius: '15px',
      padding: '20px',
      zIndex: 1000,
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.3)'
    }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '15px'
      }}>
        <h4 style={{ 
          color: 'var(--faded-white)', 
          margin: 0,
          fontSize: '1rem'
        }}>
          Now Playing
        </h4>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            onClick={onDownload}
            style={{
              background: 'var(--electric-violet)',
              border: 'none',
              borderRadius: '6px',
              color: 'white',
              padding: '6px 12px',
              cursor: 'pointer',
              fontSize: '0.8rem'
            }}
            title="Download this song"
          >
            ⬇️
          </button>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--cloud-lavender)',
              fontSize: '1.2rem',
              cursor: 'pointer'
            }}
          >
            ✕
          </button>
        </div>
      </div>

      <p style={{
        color: 'var(--cloud-lavender)',
        margin: '0 0 15px 0',
        fontSize: '0.9rem',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
      }}>
        {songTitle}
      </p>

      {/* Audio Element */}
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        style={{ display: 'none' }}
        crossOrigin="anonymous"
      />

      {/* Progress Bar */}
      <div style={{ marginBottom: '15px' }}>
        <input
          type="range"
          min={0}
          max={duration || 0}
          value={currentTime}
          onChange={handleSeekChange}
          disabled={!duration || hasError}
          style={{
            width: '100%',
            height: '6px',
            background: hasError ? '#FF6B6B' : `linear-gradient(to right, var(--neon-magenta) 0%, var(--neon-magenta) ${(currentTime / (duration || 1)) * 100}%, var(--midnight-black) ${(currentTime / (duration || 1)) * 100}%, var(--midnight-black) 100%)`,
            borderRadius: '3px',
            outline: 'none',
            cursor: (!duration || hasError) ? 'not-allowed' : 'pointer'
          }}
        />
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '0.8rem',
          color: 'var(--cloud-lavender)',
          marginTop: '5px'
        }}>
          <span>{formatTime(currentTime)}</span>
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Controls */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '15px'
      }}>
        <button
          onClick={handlePlayPause}
          disabled={isLoading || hasError}
          style={{
            background: hasError ? '#FF6B6B' : 'var(--neon-magenta)',
            border: 'none',
            borderRadius: '50%',
            width: '40px',
            height: '40px',
            color: 'white',
            cursor: (isLoading || hasError) ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1rem',
            opacity: (isLoading || hasError) ? 0.6 : 1
          }}
          title={hasError ? 'Playback Error' : (isPlaying ? 'Pause' : 'Play')}
        >
          {hasError ? '❌' : (isLoading ? '⏳' : (isPlaying ? '❚❚' : '▶'))}
        </button>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flex: 1
        }}>
          <span style={{ color: 'var(--cloud-lavender)', fontSize: '0.8rem' }}>
            🔈
          </span>
          <input
            type="range"
            min="0"
            max="1"
            step="0.1"
            value={volume}
            onChange={handleVolumeChange}
            disabled={hasError}
            style={{
              width: '100%',
              height: '4px',
              background: hasError ? '#FF6B6B' : 'var(--midnight-black)',
              borderRadius: '2px',
              outline: 'none',
              cursor: hasError ? 'not-allowed' : 'pointer'
            }}
          />
        </div>
      </div>

      {/* Loading indicator */}
      {isLoading && !hasError && (
        <div style={{
          marginTop: '10px',
          fontSize: '0.8rem',
          color: 'var(--cloud-lavender)',
          textAlign: 'center'
        }}>
          Loading: {Math.round((currentTime / (duration || 1)) * 100)}%
        </div>
      )}

      {/* Error state */}
      {hasError && (
        <div style={{
          marginTop: '10px',
          fontSize: '0.8rem',
          color: '#FF6B6B',
          textAlign: 'center'
        }}>
          Failed to load audio. The file may not be available.
        </div>
      )}
    </div>
  );
}

export default AudioPlayer;