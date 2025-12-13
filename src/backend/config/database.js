const { MongoClient } = require('mongodb');

class Database {
  constructor() {
    // Use your MongoDB Atlas connection string
    this.connectionString = process.env.MONGODB_URI;
    this.dbName = 'uzitrackerdb';
    this.client = null;
    this.db = null;
    this.isConnecting = false;
  }

  async connect() {
    if (this.client && this.client.isConnected()) {
      return this.db;
    }

    if (this.isConnecting) {
      await new Promise(resolve => setTimeout(resolve, 1000));
      return this.connect();
    }

    this.isConnecting = true;
    
    try {
      console.log('🔌 Connecting to MongoDB Atlas...');
      this.client = new MongoClient(this.connectionString, {
        useNewUrlParser: true,
        useUnifiedTopology: true,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
      });
      
      await this.client.connect();
      this.db = this.client.db(this.dbName);
      
      // Ensure collections exist and have proper indexes
      await this.initializeCollections();
      
      console.log('✅ MongoDB Atlas connected successfully');
      console.log(`📊 Database: ${this.dbName}`);
      console.log(`🗂️  Collections: current_songs, all_songs, removed_songs`);
      
      return this.db;
    } catch (error) {
      console.error('❌ MongoDB connection error:', error);
      throw error;
    } finally {
      this.isConnecting = false;
    }
  }

  async initializeCollections() {
    const collections = ['current_songs', 'all_songs', 'removed_songs'];
    
    for (const collectionName of collections) {
      const collection = this.db.collection(collectionName);
      
      // Create unique index on id field
      await collection.createIndex({ id: 1 }, { unique: true });
      
      // Create index on lastUpdated for sorting
      await collection.createIndex({ lastUpdated: -1 });
      
      console.log(`✅ Initialized collection: ${collectionName}`);
    }
  }

  getDB() {
    if (!this.db) {
      throw new Error('Database not connected. Call connect() first.');
    }
    return this.db;
  }

  async close() {
    if (this.client) {
      await this.client.close();
      console.log('🔌 MongoDB connection closed');
    }
  }

  async testConnection() {
    try {
      const db = await this.connect();
      await db.command({ ping: 1 });
      return true;
    } catch (error) {
      console.error('Connection test failed:', error);
      return false;
    }
  }
}

// Singleton instance
const database = new Database();

async function connectDB() {
  return database.connect();
}

function getDB() {
  return database.getDB();
}

async function getDBSafe() {
  try {
    return await database.connect();
  } catch (error) {
    console.error('Failed to get database connection:', error);
    throw error;
  }
}

async function testConnection() {
  return database.testConnection();
}

module.exports = {
  connectDB,
  getDB,
  getDBSafe,
  testConnection,
  closeDB: () => database.close()
};
