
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
        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL,
            event_date TEXT NOT NULL,
            guest_count INTEGER NOT NULL,
            event_type TEXT,
            package_name TEXT,
            message TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);

    console.log("Turso bookings table is ready.");
}

module.exports = { db, initializeDatabase };
