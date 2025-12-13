const { getDB, getDBSafe } = require('../config/database');

async function readJSON(collectionName) {
  try {
    const db = await getDBSafe();
    const collection = db.collection(collectionName);
    const data = await collection.find({}).toArray();
    
    // Convert MongoDB BSON to plain JSON objects and add endpoint URLs
    const processedData = data.map(song => {
      const plainSong = { ...song };
      // Remove MongoDB _id field to avoid conflicts
      delete plainSong._id;
      return {
        ...plainSong,
        endpointUrl: `/api/songs/${song.id}`
      };
    });
    
    console.log(`Read ${processedData.length} documents from ${collectionName}`);
    return processedData;
  } catch (error) {
    console.log(`Error reading ${collectionName}:`, error);
    return [];
  }
}

async function writeJSON(collectionName, data) {
  try {
    const db = await getDBSafe();
    const collection = db.collection(collectionName);
    
    // Remove endpoint URLs and ensure data is in proper format for MongoDB
    const dataToWrite = Array.isArray(data) 
      ? data.map(({ endpointUrl, _id, ...rest }) => rest)
      : data;
    
    // For arrays, we'll replace the entire collection
    if (Array.isArray(dataToWrite)) {
      // Clear the collection and insert new data
      await collection.deleteMany({});
      if (dataToWrite.length > 0) {
        // Ensure all IDs are properly formatted
        const formattedData = dataToWrite.map(item => ({
          ...item,
          id: parseInt(item.id) || item.id,
          lastUpdated: item.lastUpdated || new Date().toISOString()
        }));
        await collection.insertMany(formattedData);
      }
      console.log(`Successfully wrote ${dataToWrite.length} items to ${collectionName}`);
    } else {
      // For single documents, use upsert
      const formattedData = {
        ...dataToWrite,
        id: parseInt(dataToWrite.id) || dataToWrite.id,
        lastUpdated: dataToWrite.lastUpdated || new Date().toISOString()
      };
      await collection.replaceOne({ id: formattedData.id }, formattedData, { upsert: true });
    }
    
    return dataToWrite;
  } catch (error) {
    console.error(`Error writing to ${collectionName}:`, error);
    throw error;
  }
}

// Sanity check function to clean up all_songs
async function sanityCheckAllSongs(currentSongs, removedSongs, allSongs) {
  try {
    console.log('🔄 Running sanity check on all_songs collection...');
    
    // Create sets of valid song IDs from current and removed songs
    const currentSongIds = new Set(currentSongs.map(song => song.id));
    const removedSongIds = new Set(removedSongs.map(song => song.id));
    const validSongIds = new Set([...currentSongIds, ...removedSongIds]);
    
    // Find songs in all_songs that are not in current or removed
    const orphanedSongs = allSongs.filter(song => !validSongIds.has(song.id));
    
    if (orphanedSongs.length > 0) {
      console.log(`🗑️  Found ${orphanedSongs.length} orphaned songs in all_songs to remove:`);
      orphanedSongs.forEach(song => {
        console.log(`   - ${song.title} (ID: ${song.id})`);
      });
      
      // Keep only valid songs
      const cleanedAllSongs = allSongs.filter(song => validSongIds.has(song.id));
      
      console.log(`✅ Sanity check complete: Removed ${orphanedSongs.length} orphaned songs`);
      console.log(`📊 all_songs count: ${allSongs.length} → ${cleanedAllSongs.length}`);
      
      return cleanedAllSongs;
    } else {
      console.log('✅ Sanity check: No orphaned songs found in all_songs');
      return allSongs;
    }
  } catch (error) {
    console.error('❌ Error during sanity check:', error);
    return allSongs; // Return original array if error occurs
  }
}

async function updatePlaylistData(playlist) {
  try {
    console.log(`Processing playlist data...`);
    
    // Check if playlist has tracks
    if (!playlist || !playlist.tracks || !Array.isArray(playlist.tracks)) {
      console.warn('No tracks found in playlist or playlist is invalid');
      
      // Read existing data to maintain current state
      const previousSongs = await readJSON('current_songs');
      const allSongs = await readJSON('all_songs');
      const removedSongs = await readJSON('removed_songs');
      
      return { 
        current: previousSongs.map(song => ({ ...song, endpointUrl: `/api/songs/${song.id}` })), 
        removed: removedSongs.map(song => ({ ...song, endpointUrl: `/api/songs/${song.id}` })),
        added: 0,
        sanityCheck: {
          performed: true,
          orphanedSongsRemoved: 0
        }
      };
    }
    
    console.log(`Processing ${playlist.tracks.length} tracks from playlist`);
    
    const currentTracks = playlist.tracks.map(track => ({
      id: track.id,
      urn: track.urn,
      title: track.title,
      url: track.permalink_url,
      duration: track.duration,
      playCount: track.playback_count,
      likes: track.likes_count,
      commentsCount: track.comment_count,
      genre: track.genre,
      thumbnail: track.artwork_url,
      author: track.user ? {
        name: track.user.username,
        username: track.user.permalink,
        url: track.user.permalink_url
      } : null,
      publishedAt: track.created_at,
      lastUpdated: new Date().toISOString()
    }));

    console.log(`Mapped ${currentTracks.length} tracks for database`);

    const previousSongs = await readJSON('current_songs');
    const allSongs = await readJSON('all_songs');
    
    console.log(`Previous songs: ${previousSongs.length}, All songs: ${allSongs.length}`);
    
    const removedSongs = previousSongs.filter(prev => 
      !currentTracks.some(current => current.id === prev.id)
    );
    
    console.log(`Found ${removedSongs.length} removed songs`);
    
    const existingRemoved = await readJSON('removed_songs');
    const existingRemovedIds = new Set(existingRemoved.map(song => song.id));
    const newRemoved = removedSongs.filter(song => !existingRemovedIds.has(song.id));
    const updatedRemoved = [...existingRemoved, ...newRemoved];
    
    await writeJSON('removed_songs', updatedRemoved);
    await writeJSON('current_songs', currentTracks);

    const existingAllIds = new Set(allSongs.map(song => song.id));
    const newTracks = currentTracks.filter(track => !existingAllIds.has(track.id));
    
    // Update existing songs in all_songs with current data
    const updatedAllSongs = allSongs.map(song => {
      const currentVersion = currentTracks.find(t => t.id === song.id);
      return currentVersion ? { 
        ...song, 
        ...currentVersion, 
        lastUpdated: new Date().toISOString() 
      } : song;
    });
    
    // Add new tracks
    const finalAllSongs = [...updatedAllSongs, ...newTracks];
    
    // Run sanity check to remove orphaned songs from all_songs
    const sanitizedAllSongs = await sanityCheckAllSongs(currentTracks, updatedRemoved, finalAllSongs);
    
    await writeJSON('all_songs', sanitizedAllSongs);

    return { 
      current: currentTracks.map(song => ({ ...song, endpointUrl: `/api/songs/${song.id}` })), 
      removed: newRemoved.map(song => ({ ...song, endpointUrl: `/api/songs/${song.id}` })),
      added: newTracks.length,
      sanityCheck: {
        performed: true,
        orphanedSongsRemoved: finalAllSongs.length - sanitizedAllSongs.length
      }
    };
  } catch (error) {
    console.error('Error updating playlist data:', error);
    // Return existing data instead of throwing
    const previousSongs = await readJSON('current_songs');
    const removedSongs = await readJSON('removed_songs');
    
    return { 
      current: previousSongs.map(song => ({ ...song, endpointUrl: `/api/songs/${song.id}` })), 
      removed: removedSongs.map(song => ({ ...song, endpointUrl: `/api/songs/${song.id}` })),
      added: 0,
      error: error.message
    };
  }
}

// Get song by ID from any collection
async function getSongById(songId) {
  try {
    const db = await getDBSafe();
    const songIdNum = parseInt(songId);
    
    // Search in current_songs
    let song = await db.collection('current_songs').findOne({ id: songIdNum });
    if (song) {
      const { _id, ...songData } = song;
      return songData;
    }
    
    // Search in all_songs
    song = await db.collection('all_songs').findOne({ id: songIdNum });
    if (song) {
      const { _id, ...songData } = song;
      return songData;
    }
    
    // Search in removed_songs
    song = await db.collection('removed_songs').findOne({ id: songIdNum });
    if (song) {
      const { _id, ...songData } = song;
      return songData;
    }
    
    return null;
  } catch (error) {
    console.error('Error getting song by ID:', error);
    return null;
  }
}

module.exports = { 
  readJSON, 
  writeJSON, 
  updatePlaylistData,
  getSongById,
  sanityCheckAllSongs 
};
