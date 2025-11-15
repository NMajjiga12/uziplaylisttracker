const express = require('express');
const path = require('path');
const { connectDB, testConnection } = require('./config/database');
const playlistRoutes = require('./routes/playlistRoutes');
const audioRoutes = require('./routes/audioRoutes');
const songRoutes = require('./routes/songRoutes');
const { startPlaylistScheduler } = require('./utils/scheduler');
const app = express();
const PORT = process.env.PORT || 3000;

// Initialize MongoDB connection before starting server
async function initializeServer() {
  try {
    console.log('🔄 Initializing MongoDB connection...');
    await connectDB();
    
    // Test the connection
    const connectionSuccessful = await testConnection();
    if (!connectionSuccessful) {
      throw new Error('Failed to connect to MongoDB');
    }
    
    console.log('✅ MongoDB initialized successfully');
    
    // Set up middleware and routes
    app.use(express.json());
    app.use(express.static(path.join(__dirname, '../../public')));
    app.use('/frontend', express.static(path.join(__dirname, '../frontend')));
    app.use('/api/playlist', playlistRoutes);
    app.use('/api/audio', audioRoutes);
    app.use('/api/songs', songRoutes);
    app.use('/audio', audioRoutes);

    app.get('/api/health', async (req, res) => {
      try {
        const { getDB } = require('./config/database');
        const db = getDB();
        // Test the connection
        await db.command({ ping: 1 });
        
        res.json({ 
          status: 'OK', 
          message: 'UziTrackerDB is running',
          timestamp: new Date().toISOString(),
          database: {
            type: 'MongoDB',
            name: 'uzitrackerdb',
            status: 'Connected',
            collections: ['current_songs', 'all_songs', 'removed_songs']
          }
        });
      } catch (error) {
        res.status(500).json({ 
          status: 'Error', 
          message: 'Database connection failed',
          error: error.message
        });
      }
    });

    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, '../../public/index.html'));
    });

    // Start server
    app.listen(PORT, () => {
      console.log(`🎵 UziTrackerDB Server running on port ${PORT}`);
      console.log(`🌐 Frontend available at: http://localhost:${PORT}`);
      console.log(`🔍 API Health check: http://localhost:${PORT}/api/health`);
      console.log(`🎶 Song endpoints available at: http://localhost:${PORT}/api/songs/{id}`);
      console.log(`🗄️  Database: MongoDB - uzitrackerdb`);
      console.log(`🗂️  Collections: current_songs, all_songs, removed_songs`);
      
      // Start scheduler after server is running
      startPlaylistScheduler();
    });

  } catch (error) {
    console.error('❌ Failed to initialize server:', error);
    process.exit(1);
  }
}

// Start the server
initializeServer();