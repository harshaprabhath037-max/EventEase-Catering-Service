
require("dotenv").config();

const { createClient } = require("@libsql/client");

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
    throw new Error(
        "Turso credentials are missing. Check your .env file."
    );
}

const db = createClient({
    url,
    authToken
});

async function initializeDatabase() {
   await db.execute(`
    CREATE TABLE IF NOT EXISTS sessions (
        session_id TEXT PRIMARY KEY,
        session_data TEXT NOT NULL,
        expires_at INTEGER NOT NULL
    )
`);

console.log("Turso bookings and sessions tables are ready.");
}

module.exports = { db, initializeDatabase };
