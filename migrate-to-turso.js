
require("dotenv").config();

const Database = require("better-sqlite3");
const { createClient } = require("@libsql/client");
const path = require("path");

async function migrate() {
    const url = process.env.TURSO_DATABASE_URL;
    const authToken = process.env.TURSO_AUTH_TOKEN;

    if (!url || !authToken) {
        throw new Error(
            "Turso credentials are missing. Check your .env file."
        );
    }

    // Open the local database in read-only mode.
    const localDb = new Database(
        path.join(__dirname, "eventease.db"),
        { readonly: true }
    );

    const columns = [
        "id",
        "customer_name",
        "email",
        "phone",
        "event_date",
        "guest_count",
        "event_type",
        "package_name",
        "message",
        "created_at"
    ];

    const bookings = localDb.prepare(
        `SELECT ${columns.join(", ")}
         FROM bookings ORDER BY id`
    ).all();

    const turso = createClient({ url, authToken });

    try {
        await turso.execute(`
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

        let inserted = 0;
        let alreadyPresent = 0;

        for (const booking of bookings) {
            const existing = await turso.execute({
                sql: `SELECT ${columns.join(", ")}
                      FROM bookings WHERE id = ?`,
                args: [booking.id]
            });

            if (existing.rows.length > 0) {
                const row = existing.rows[0];

                const same = columns.every(
                    column =>
                        (row[column] ?? null) ===
                        (booking[column] ?? null)
                );

                if (!same) {
                    throw new Error(
                        `Booking ID ${booking.id} conflicts with a Turso record.`
                    );
                }

                alreadyPresent++;
                continue;
            }

            await turso.execute({
                sql: `INSERT INTO bookings
                    (${columns.join(", ")})
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                args: columns.map(column => booking[column] ?? null)
            });

            inserted++;
        }

        const result = await turso.execute(
            "SELECT COUNT(*) AS total FROM bookings"
        );

        console.log("Local bookings:", bookings.length);
        console.log("Newly copied:", inserted);
        console.log("Already present:", alreadyPresent);
        console.log("Total bookings in Turso:", result.rows[0].total);
        console.log("Migration verification completed.");
    } finally {
        localDb.close();
        await turso.close();
    }
}

migrate().catch(error => {
    console.error("Migration stopped:", error.message);
    process.exitCode = 1;
});
