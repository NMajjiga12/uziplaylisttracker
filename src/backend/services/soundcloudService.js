const Soundcloud = require("soundcloud.ts").default;

let soundcloudInstance = null;

function initializeSoundCloud() {
  if (!soundcloudInstance) {
    try {
      soundcloudInstance = new Soundcloud();
      console.log('SoundCloud client initialized');
    } catch (error) {
      console.error('Failed to initialize SoundCloud:', error);
      throw error;
    }
  }
  return soundcloudInstance;
}

async function fetchPlaylist(playlistUrl) {
  try {
    initializeSoundCloud();
    
    console.log(`Fetching playlist: ${playlistUrl}`);
    
    const playlist = await soundcloudInstance.playlists.getAlt(playlistUrl);
    
    if (!playlist) {
      throw new Error('No playlist data received');
    }
    
    console.log(`✅ Playlist "${playlist.title}" fetched successfully`);
    console.log(`📊 Tracks found: ${playlist.tracks ? playlist.tracks.length : 0}`);
    
    return playlist;
  } catch (error) {
    console.error('❌ Error fetching playlist:', error);
    
    console.log('🔄 Trying alternative method...');
    try {
      const resolved = await soundcloudInstance.resolve.get(playlistUrl);
      if (resolved && resolved.kind === 'playlist') {
        const playlist = await soundcloudInstance.playlists.get(resolved.id);
        console.log(`✅ Fallback successful, tracks: ${playlist.tracks.length}`);
        return playlist;
      }
    } catch (fallbackError) {
      console.error('❌ Fallback also failed:', fallbackError);
    }
    
    throw new Error(`Failed to fetch playlist: ${error.message}`);
  }
}

module.exports = { fetchPlaylist };