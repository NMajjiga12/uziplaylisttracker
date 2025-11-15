const express = require('express');
const { fetchPlaylist } = require('../services/soundcloudService');
const { updatePlaylistData, readJSON } = require('../models/playlistModel');
const router = express.Router();

const PLAYLIST_URL = "https://soundcloud.com/luvshrimpie/sets/bufminl3qogq";

router.post('/update', async (req, res) => {
  try {
    console.log('Starting playlist update...');
    const playlist = await fetchPlaylist(PLAYLIST_URL);
    
    if (!playlist || !playlist.tracks) {
      throw new Error('Invalid playlist data received from SoundCloud');
    }
    
    console.log(`Fetched playlist: "${playlist.title}" with ${playlist.tracks.length} tracks`);
    
    const result = await updatePlaylistData(playlist);
    console.log(`Update completed: ${result.current.length} current, ${result.removed.length} removed`);
    
    res.json({ 
      success: true, 
      message: `Updated ${result.current.length} songs, ${result.removed.length} removed`,
      data: result
    });
  } catch (error) {
    console.error('Playlist update error:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message
    });
  }
});

router.get('/current', async (req, res) => {
  try {
    const songs = await readJSON('current_songs');
    console.log(`Returning ${songs.length} current songs`);
    res.json(songs || []);
  } catch (error) {
    console.error('Error reading current songs:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/updates', async (req, res) => {
  try {
    const [current, removed, all] = await Promise.all([
      readJSON('current_songs'),
      readJSON('removed_songs'),
      readJSON('all_songs')
    ]);
    
    console.log(`Updates: ${current.length} current, ${removed.length} removed, ${all.length} all`);
    
    res.json({ 
      current: current || [], 
      removed: removed || [], 
      all: all || [] 
    });
  } catch (error) {
    console.error('Error reading update data:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/realtime-updates', async (req, res) => {
  try {
    const [current, removed, all] = await Promise.all([
      readJSON('current_songs'),
      readJSON('removed_songs'),
      readJSON('all_songs')
    ]);
    
    console.log(`Realtime updates: ${current.length} current, ${removed.length} removed, ${all.length} all`);
    
    res.json({
      success: true,
      current: current || [],
      removed: removed || [], 
      all: all || [],
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Error in realtime-updates:', error);
    res.status(500).json({ 
      success: false, 
      error: error.message 
    });
  }
});

module.exports = router;