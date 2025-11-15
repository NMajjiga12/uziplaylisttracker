const { MongoClient, ServerApiVersion } = require('mongodb');
const uri = process.env.MONGODB_URI;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
  maxPoolSize: 10,
  minPoolSize: 5,
  connectTimeoutMS: 10000,
  socketTimeoutMS: 45000,
});

let database = null;
let isConnecting = false;
let connectionPromise = null;

async function connectDB() {
  // If already connected, return the database
  if (database) {
    return database;
  }
  
  // If connecting in progress, wait for that promise
  if (isConnecting) {
    return connectionPromise;
  }
  
  // Start new connection
  isConnecting = true;
  connectionPromise = new Promise(async (resolve, reject) => {
    try {
      console.log('🔄 Connecting to MongoDB...');
      await client.connect();
      database = client.db('uzitrackerdb');
      
      // Create indexes for better performance
      await database.collection('current_songs').createIndex({ id: 1 });
      await database.collection('all_songs').createIndex({ id: 1 });
      await database.collection('removed_songs').createIndex({ id: 1 });
      await database.collection('all_songs').createIndex({ lastUpdated: -1 });
      
      console.log('✅ Successfully connected to MongoDB!');
      console.log('📊 Database: uzitrackerdb');
      console.log('🗂️  Collections: current_songs, all_songs, removed_songs');
      
      resolve(database);
    } catch (error) {
      console.error('❌ MongoDB connection error:', error);
      database = null;
      isConnecting = false;
      connectionPromise = null;
      reject(error);
    }
  });
  
  return connectionPromise;
}

function getDB() {
  if (!database) {
    throw new Error('Database not initialized. Call connectDB first.');
  }
  return database;
}

// Safe version that tries to connect if not initialized
async function getDBSafe() {
  if (!database) {
    await connectDB();
  }
  return database;
}

async function closeDB() {
  try {
    if (client) {
      await client.close();
      database = null;
      isConnecting = false;
      connectionPromise = null;
      console.log('MongoDB connection closed');
    }
  } catch (error) {
    console.error('Error closing MongoDB connection:', error);
  }
}

// Test connection function
async function testConnection() {
  try {
    const db = await getDBSafe();
    await db.command({ ping: 1 });
    console.log('✅ MongoDB connection test: PASSED');
    return true;
  } catch (error) {
    console.error('❌ MongoDB connection test: FAILED', error);
    return false;
  }
}

module.exports = { 
  connectDB, 
  getDB, 
  getDBSafe,
  closeDB, 
  testConnection 
};