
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
    // Store login sessions.
    await db.execute(`
        CREATE TABLE IF NOT EXISTS sessions (
            session_id TEXT PRIMARY KEY,
            session_data TEXT NOT NULL,
            expires_at INTEGER NOT NULL
        )
    `);

    // Store registered customer accounts.
    await db.execute(`
        CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL COLLATE NOCASE UNIQUE,
            phone TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);

    
    // Add booking status without deleting existing bookings.
    const bookingColumns = await db.execute(
        "PRAGMA table_info(bookings)"
    );

    const hasStatusColumn = bookingColumns.rows.some(
        column => column.name === "status"
    );

    if (!hasStatusColumn) {
        await db.execute(`
            ALTER TABLE bookings
            ADD COLUMN status TEXT NOT NULL DEFAULT 'Pending'
        `);
    }

    console.log(
        "Turso sessions, customer tables and booking status are ready."
    );

}

module.exports = { db, initializeDatabase };
