require('dotenv').config();
const { MongoClient, ServerApiVersion } = require('mongodb');

const uri = process.env.MONGO_URI || "mongodb+srv://kastokool:SnhIFjADXiwSWOFv@kastokool.t2gyzbp.mongodb.net/?retryWrites=true&w=majority&appName=kastokool";

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    // Connect the client to the server (optional starting in v4.7)
    console.log('Attempting to connect to MongoDB...');
    await client.connect();
    // Send a ping to confirm a successful connection
    await client.db('admin').command({ ping: 1 });
    console.log('Pinged your deployment. You successfully connected to MongoDB!');
    return 0;
  } catch (err) {
    console.error('MongoDB connection error:', err && err.message ? err.message : err);
    return 1;
  } finally {
    try { await client.close(); } catch (e) { /* ignore */ }
  }
}

run().then(code => process.exit(code)).catch(err => { console.error(err); process.exit(1); });
