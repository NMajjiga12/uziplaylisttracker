const Soundcloud = require("soundcloud.ts").default;

let soundcloudInstance = null;

function initializeSoundCloud() {
  if (!soundcloudInstance) {
    try {
      // Add a client ID for better reliability
      soundcloudInstance = new Soundcloud();
      console.log('SoundCloud client initialized');
    } catch (error) {
      console.error('Failed to initialize SoundCloud:', error);
      // Don't throw error, just log it
    }
  }
  return soundcloudInstance;
}

async function fetchPlaylist(playlistUrl) {
  try {
    initializeSoundCloud();
    
    console.log(`Fetching playlist: ${playlistUrl}`);
    
    if (!soundcloudInstance) {
      console.error('SoundCloud client not initialized');
      // Return mock data or empty playlist to prevent app from crashing
      return {
        title: "SoundCloud Playlist",
        tracks: []
      };
    }
    
    let playlist;
    
    // Try multiple approaches to get playlist
    try {
      playlist = await soundcloudInstance.playlists.getAlt(playlistUrl);
    } catch (firstError) {
      console.log('First method failed, trying alternative...');
      try {
        const resolved = await soundcloudInstance.resolve.get(playlistUrl);
        if (resolved && resolved.kind === 'playlist') {
          playlist = await soundcloudInstance.playlists.get(resolved.id);
        }
      } catch (secondError) {
        console.error('Both methods failed:', secondError);
      }
    }
    
    if (!playlist) {
      console.warn('Could not fetch playlist, returning empty data');
      return {
        title: "SoundCloud Playlist",
        tracks: []
      };
    }
    
    console.log(`✅ Playlist "${playlist.title}" fetched successfully`);
    console.log(`📊 Tracks found: ${playlist.tracks ? playlist.tracks.length : 0}`);
    
    return playlist;
  } catch (error) {
    console.error('❌ Error fetching playlist:', error);
    
    // Return empty data instead of throwing
    return {
      title: "SoundCloud Playlist",
      tracks: []
    };
  }
}

module.exports = { fetchPlaylist };
