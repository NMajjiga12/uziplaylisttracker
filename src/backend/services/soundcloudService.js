const Soundcloud = require("soundcloud.ts").default;

let soundcloudInstance = null;
let clientIdAttempts = 0;

async function initializeSoundCloud() {
  if (soundcloudInstance) return soundcloudInstance;
  
  try {
    console.log('🎵 Initializing SoundCloud client...');
    
    // Method 1: Try without client ID (for local)
    soundcloudInstance = new Soundcloud();
    console.log('✅ SoundCloud client initialized without explicit Client ID');
    return soundcloudInstance;
  } catch (error) {
    console.warn('Initial SoundCloud init failed, retrying with manual approach...');
    
    try {
      // Method 2: Try with a common public client ID
      // You can also fetch one dynamically from SoundCloud page
      soundcloudInstance = new Soundcloud('a3e059563d7fd3372b49b37f00a00bcf'); // Common public client ID
      console.log('✅ SoundCloud client initialized with fallback Client ID');
      return soundcloudInstance;
    } catch (fallbackError) {
      console.error('❌ All SoundCloud initialization attempts failed:', fallbackError);
      
      // Create a mock instance that won't crash the app
      soundcloudInstance = {
        playlists: {
          getAlt: async () => {
            console.warn('⚠️ Using mock SoundCloud client - no real data will be fetched');
            return { title: 'Mock Playlist', tracks: [] };
          }
        }
      };
      
      console.log('🔄 Created mock SoundCloud client to prevent app crash');
      return soundcloudInstance;
    }
  }
}

async function fetchPlaylist(playlistUrl) {
  try {
    console.log(`🎶 Fetching playlist: ${playlistUrl}`);
    
    await initializeSoundCloud();
    
    // Check if we're using a mock instance
    if (!soundcloudInstance.playlists || typeof soundcloudInstance.playlists.getAlt !== 'function') {
      console.warn('⚠️ Using mock SoundCloud client, returning empty playlist');
      return {
        title: 'SoundCloud Playlist',
        tracks: [],
        mock: true
      };
    }
    
    console.log('🔄 Attempting to fetch playlist data...');
    const playlist = await soundcloudInstance.playlists.getAlt(playlistUrl);
    
    if (!playlist) {
      console.warn('❌ No playlist data received from SoundCloud');
      return {
        title: 'SoundCloud Playlist',
        tracks: [],
        error: 'No data received'
      };
    }
    
    console.log(`✅ Successfully fetched playlist: "${playlist.title}"`);
    console.log(`📊 Tracks found: ${playlist.tracks ? playlist.tracks.length : 0}`);
    
    return playlist;
  } catch (error) {
    console.error('❌ Error fetching playlist:', error.message);
    
    // Return mock data to keep the app running
    return {
      title: 'SoundCloud Playlist (Fallback)',
      tracks: [],
      error: error.message
    };
  }
}

module.exports = { fetchPlaylist, initializeSoundCloud };
