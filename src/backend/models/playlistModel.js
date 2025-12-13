const { getDB, getDBSafe } = require('../config/database');

async function readJSON(collectionName) {
  try {
    const db = await getDBSafe();
    const collection = db.collection(collectionName);
    const data = await collection.find({}).sort({ lastUpdated: -1 }).toArray();
    
    console.log(`📖 Read ${data.length} documents from ${collectionName}`);
    
    // Process and clean data
    const processedData = data.map(song => {
      const cleanSong = { ...song };
      delete cleanSong._id; // Remove MongoDB _id
      return {
        ...cleanSong,
        endpointUrl: `/api/songs/${song.id}`
      };
    });
    
    return processedData;
  } catch (error) {
    console.error(`❌ Error reading ${collectionName}:`, error);
    return [];
  }
}

async function writeJSON(collectionName, data) {
  try {
    const db = await getDBSafe();
    const collection = db.collection(collectionName);
    
    // Clean data - remove MongoDB _id and endpointUrl
    const dataToWrite = Array.isArray(data) 
      ? data.map(({ _id, endpointUrl, ...rest }) => ({
          ...rest,
          id: parseInt(rest.id) || rest.id,
          lastUpdated: rest.lastUpdated || new Date().toISOString()
        }))
      : {
          ...data,
          id: parseInt(data.id) || data.id,
          lastUpdated: data.lastUpdated || new Date().toISOString()
        };
    
    if (Array.isArray(dataToWrite)) {
      // Clear collection and insert new data
      await collection.deleteMany({});
      if (dataToWrite.length > 0) {
        await collection.insertMany(dataToWrite);
      }
      console.log(`📝 Wrote ${dataToWrite.length} items to ${collectionName}`);
    } else {
      // Upsert single document
      await collection.updateOne(
        { id: dataToWrite.id },
        { $set: dataToWrite },
        { upsert: true }
      );
      console.log(`📝 Upserted song ${dataToWrite.id} to ${collectionName}`);
    }
    
    return dataToWrite;
  } catch (error) {
    console.error(`❌ Error writing to ${collectionName}:`, error);
    throw error;
  }
}

async function sanityCheckAllSongs(currentSongs, removedSongs, allSongs) {
  try {
    console.log('🔄 Running sanity check on all_songs collection...');
    
    const currentSongIds = new Set(currentSongs.map(song => song.id));
    const removedSongIds = new Set(removedSongs.map(song => song.id));
    const validSongIds = new Set([...currentSongIds, ...removedSongIds]);
    
    const orphanedSongs = allSongs.filter(song => !validSongIds.has(song.id));
    
    if (orphanedSongs.length > 0) {
      console.log(`🗑️  Found ${orphanedSongs.length} orphaned songs to remove:`);
      orphanedSongs.forEach(song => {
        console.log(`   - ${song.title} (ID: ${song.id})`);
      });
      
      const cleanedAllSongs = allSongs.filter(song => validSongIds.has(song.id));
      console.log(`✅ Sanity check complete: Removed ${orphanedSongs.length} orphaned songs`);
      console.log(`📊 all_songs count: ${allSongs.length} → ${cleanedAllSongs.length}`);
      
      return cleanedAllSongs;
    } else {
      console.log('✅ Sanity check: No orphaned songs found');
      return allSongs;
    }
  } catch (error) {
    console.error('❌ Error during sanity check:', error);
    return allSongs;
  }
}

async function updatePlaylistData(playlist) {
  try {
    console.log('🔄 Starting playlist update...');
    
    // Handle empty or invalid playlist data
    if (!playlist || !playlist.tracks || !Array.isArray(playlist.tracks) || playlist.tracks.length === 0) {
      console.warn('⚠️ No tracks found in playlist or playlist is empty');
      
      // Return existing data
      const [currentSongs, allSongs, removedSongs] = await Promise.all([
        readJSON('current_songs'),
        readJSON('all_songs'),
        readJSON('removed_songs')
      ]);
      
      return {
        current: currentSongs,
        removed: removedSongs,
        added: 0,
        updated: 0,
        totalCurrent: currentSongs.length,
        totalAll: allSongs.length,
        sanityCheck: { performed: false, reason: 'No new tracks' }
      };
    }
    
    console.log(`📊 Processing ${playlist.tracks.length} tracks from playlist`);
    
    // Map tracks to our schema
    const currentTracks = playlist.tracks.map(track => ({
      id: parseInt(track.id) || track.id,
      urn: track.urn,
      title: track.title,
      url: track.permalink_url || `https://soundcloud.com/${track.user?.permalink}/${track.permalink}`,
      duration: track.duration,
      playCount: track.playback_count || 0,
      likes: track.likes_count || 0,
      commentsCount: track.comment_count || 0,
      genre: track.genre || 'Unknown',
      thumbnail: track.artwork_url || track.user?.avatar_url,
      author: track.user ? {
        name: track.user.username,
        username: track.user.permalink,
        url: track.user.permalink_url
      } : { name: 'Unknown', username: 'unknown', url: '#' },
      publishedAt: track.created_at || new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
      // Generate S3 URL pattern
      s3Url: `https://uzitrackerdb.s3.amazonaws.com/${encodeURIComponent(track.title)}%20-%20${encodeURIComponent(track.user?.username || 'Unknown')}%20[${track.id}].opus`
    }));

    console.log(`✅ Mapped ${currentTracks.length} tracks for database`);
    
    // Read existing data
    const [previousSongs, existingAllSongs, existingRemovedSongs] = await Promise.all([
      readJSON('current_songs'),
      readJSON('all_songs'),
      readJSON('removed_songs')
    ]);
    
    console.log(`📊 Existing: ${previousSongs.length} current, ${existingAllSongs.length} all, ${existingRemovedSongs.length} removed`);
    
    // Identify removed songs
    const removedSongs = previousSongs.filter(prev => 
      !currentTracks.some(current => current.id === prev.id)
    ).map(song => ({
      ...song,
      removedAt: new Date().toISOString(),
      lastUpdated: new Date().toISOString()
    }));
    
    console.log(`🗑️  Found ${removedSongs.length} removed songs`);
    
    // Update removed_songs collection (only add new removals)
    const existingRemovedIds = new Set(existingRemovedSongs.map(song => song.id));
    const newRemoved = removedSongs.filter(song => !existingRemovedIds.has(song.id));
    const updatedRemoved = [...existingRemovedSongs, ...newRemoved];
    await writeJSON('removed_songs', updatedRemoved);
    
    // Update current_songs collection
    await writeJSON('current_songs', currentTracks);
    
    // Update all_songs collection
    const existingAllIds = new Set(existingAllSongs.map(song => song.id));
    const newTracks = currentTracks.filter(track => !existingAllIds.has(track.id));
    
    // Update existing songs with latest data
    const updatedAllSongs = existingAllSongs.map(song => {
      const currentVersion = currentTracks.find(t => t.id === song.id);
      if (currentVersion) {
        return { 
          ...song, 
          ...currentVersion, 
          lastUpdated: new Date().toISOString() 
        };
      }
      return song;
    });
    
    // Add new tracks to all_songs
    const finalAllSongs = [...updatedAllSongs, ...newTracks];
    
    // Run sanity check
    const sanitizedAllSongs = await sanityCheckAllSongs(currentTracks, updatedRemoved, finalAllSongs);
    await writeJSON('all_songs', sanitizedAllSongs);
    
    // Generate summary
    const result = {
      current: currentTracks.map(song => ({ 
        ...song, 
        endpointUrl: `/api/songs/${song.id}` 
      })),
      removed: newRemoved.map(song => ({ 
        ...song, 
        endpointUrl: `/api/songs/${song.id}` 
      })),
      added: newTracks.length,
      updated: currentTracks.length - newTracks.length,
      totalCurrent: currentTracks.length,
      totalAll: sanitizedAllSongs.length,
      totalRemoved: updatedRemoved.length,
      sanityCheck: {
        performed: true,
        orphanedSongsRemoved: finalAllSongs.length - sanitizedAllSongs.length,
        currentCount: currentTracks.length,
        allCount: sanitizedAllSongs.length,
        removedCount: updatedRemoved.length
      }
    };
    
    console.log(`✅ Update completed successfully!`);
    console.log(`📊 Summary: ${result.added} added, ${result.updated} updated, ${result.removed.length} newly removed`);
    
    return result;
  } catch (error) {
    console.error('❌ Error updating playlist data:', error);
    
    // Try to return existing data even if update failed
    try {
      const [currentSongs, removedSongs] = await Promise.all([
        readJSON('current_songs'),
        readJSON('removed_songs')
      ]);
      
      return {
        current: currentSongs,
        removed: removedSongs,
        added: 0,
        updated: 0,
        error: error.message,
        totalCurrent: currentSongs.length,
        totalRemoved: removedSongs.length
      };
    } catch (fallbackError) {
      console.error('❌ Failed to read fallback data:', fallbackError);
      throw error;
    }
  }
}

async function getSongById(songId) {
  try {
    const db = await getDBSafe();
    const songIdNum = parseInt(songId);
    
    // Search in priority order: current -> all -> removed
    const collections = ['current_songs', 'all_songs', 'removed_songs'];
    
    for (const collectionName of collections) {
      const song = await db.collection(collectionName).findOne({ id: songIdNum });
      if (song) {
        const { _id, ...songData } = song;
        return {
          ...songData,
          endpointUrl: `/api/songs/${songData.id}`,
          collection: collectionName
        };
      }
    }
    
    return null;
  } catch (error) {
    console.error('❌ Error getting song by ID:', error);
    return null;
  }
}

async function getCollectionStats() {
  try {
    const db = await getDBSafe();
    
    const stats = {};
    const collections = ['current_songs', 'all_songs', 'removed_songs'];
    
    for (const collectionName of collections) {
      const collection = db.collection(collectionName);
      const count = await collection.countDocuments();
      const latest = await collection.find({})
        .sort({ lastUpdated: -1 })
        .limit(1)
        .toArray();
      
      stats[collectionName] = {
        count,
        latestUpdate: latest[0]?.lastUpdated || null
      };
    }
    
    return stats;
  } catch (error) {
    console.error('❌ Error getting collection stats:', error);
    return null;
  }
}

module.exports = { 
  readJSON, 
  writeJSON, 
  updatePlaylistData,
  getSongById,
  sanityCheckAllSongs,
  getCollectionStats
};
