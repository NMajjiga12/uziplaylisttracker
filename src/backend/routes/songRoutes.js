const express = require('express');
const { readJSON, getSongById } = require('../models/playlistModel');
const router = express.Router();

// Get all songs with their endpoint URLs
router.get('/', async (req, res) => {
  try {
    const [currentSongs, allSongs, removedSongs] = await Promise.all([
      readJSON('current_songs'),
      readJSON('all_songs'),
      readJSON('removed_songs')
    ]);
    
    const allSongsWithEndpoints = [...currentSongs, ...allSongs, ...removedSongs].map(song => ({
      ...song,
      endpointUrl: `/api/songs/${song.id}`
    }));
    
    res.json(allSongsWithEndpoints);
  } catch (error) {
    console.error('Error fetching songs:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get specific song by ID and redirect to SoundCloud
router.get('/:id', async (req, res) => {
  try {
    const songId = parseInt(req.params.id);
    
    const song = await getSongById(songId);
    
    if (!song) {
      return res.status(404).json({ error: 'Song not found' });
    }
    
    // Track the click
    console.log(`Song ${songId} ("${song.title}") was accessed via endpoint`);
    
    // Redirect to the actual SoundCloud URL
    res.redirect(song.url);
  } catch (error) {
    console.error('Error fetching song:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get song info without redirecting
router.get('/:id/info', async (req, res) => {
  try {
    const songId = parseInt(req.params.id);
    
    const song = await getSongById(songId);
    
    if (!song) {
      return res.status(404).json({ error: 'Song not found' });
    }
    
    res.json({
      ...song,
      endpointUrl: `/api/songs/${song.id}`
    });
  } catch (error) {
    console.error('Error fetching song info:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;