const cron = require('node-cron');
const { fetchPlaylist } = require('../services/soundcloudService');
const { updatePlaylistData } = require('../models/playlistModel');
const { testConnection } = require('../config/database');

const PLAYLIST_URL = "https://soundcloud.com/luvshrimpie/sets/bufminl3qogq";

async function runPlaylistUpdate() {
  console.log('🚀 Starting playlist update...');
  try {
    // Test database connection first
    const isConnected = await testConnection();
    if (!isConnected) {
      throw new Error('Database not connected');
    }

    const playlist = await fetchPlaylist(PLAYLIST_URL);
    
    if (!playlist || !playlist.tracks) {
      throw new Error('Invalid playlist data received');
    }
    
    const result = await updatePlaylistData(playlist);
    console.log(`✅ Update completed: ${result.current.length} current, ${result.removed.length} removed, ${result.added} added`);
    return result;
  } catch (error) {
    console.error('❌ Update failed:', error.message);
    return { error: error.message };
  }
}

function startPlaylistScheduler() {
  console.log('🕐 Starting automatic playlist scheduler...');
  
  // Wait 10 seconds before first update to ensure DB is connected
  setTimeout(() => {
    runPlaylistUpdate();
  }, 10000);
  
  cron.schedule('*/10 * * * *', async () => {
    console.log('🕐 Running scheduled playlist update...');
    await runPlaylistUpdate();
  });
  
  console.log('✅ Scheduler started - updates will run in 10 seconds and every 10 minutes');
}

module.exports = { startPlaylistScheduler, runPlaylistUpdate };