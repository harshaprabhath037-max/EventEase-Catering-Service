
require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const { db, initializeDatabase } = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;
const websitePath = path.join(__dirname, "My_Resturent");

function getSessionExpiry(sessionData) {
    const expires = sessionData?.cookie?.expires;

    if (expires) {
        const timestamp = new Date(expires).getTime();
        if (Number.isFinite(timestamp)) return timestamp;
    }

    const maxAge = Number(sessionData?.cookie?.maxAge);

    return Date.now() +
        (Number.isFinite(maxAge) && maxAge > 0
            ? maxAge
            : 60 * 60 * 1000);
}

class TursoSessionStore extends session.Store {
    constructor(database) {
        super();
        this.database = database;
    }

    async get(sid, callback) {
        try {
            const result = await this.database.execute({
                sql: "SELECT session_data, expires_at FROM sessions WHERE session_id = ?",
                args: [sid]
            });

            if (result.rows.length === 0) {
                return callback(null, null);
            }

            const row = result.rows[0];

            if (Number(row.expires_at) <= Date.now()) {
                await this.destroy(sid, () => {});
                return callback(null, null);
            }

            callback(null, JSON.parse(row.session_data));
        } catch (error) {
            callback(error);
        }
    }

    async set(sid, sessionData, callback = () => {}) {
        try {
            await this.database.execute({
                sql: `INSERT INTO sessions (session_id, session_data, expires_at)
                      VALUES (?, ?, ?)
                      ON CONFLICT(session_id) DO UPDATE SET
                      session_data = excluded.session_data,
                      expires_at = excluded.expires_at`,
                args: [
                    sid,
                    JSON.stringify(sessionData),
                    getSessionExpiry(sessionData)
                ]
            });
        console.log("DEBUG: Turso session saved");
            callback(null);
        } catch (error) {
            callback(error);
        }
    }

    async destroy(sid, callback = () => {}) {
        try {
            await this.database.execute({
                sql: "DELETE FROM sessions WHERE session_id = ?",
                args: [sid]
            });

            callback(null);
        } catch (error) {
            callback(error);
        }
    }

    async touch(sid, sessionData, callback = () => {}) {
        try {
            await this.database.execute({
                sql: "UPDATE sessions SET expires_at = ? WHERE session_id = ?",
                args: [getSessionExpiry(sessionData), sid]
            });

            callback(null);
        } catch (error) {
            callback(error);
        }
    }
}

if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

app.use(express.json());

app.use(
    session({
        name: "eventease.sid",
        store: new TursoSessionStore(db),
        secret: process.env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: 60 * 60 * 1000
        }
    })
);

// Protect administrator pages and APIs
function requireAdmin(req, res, next) {
    if (req.session && req.session.isAdmin === true) {
        return next();
    }

    if (req.path === "/bookings.html") {
        return res.redirect("/login.html");
    }

    return res.status(401).json({
        message: "Please log in as an administrator."
    });
}

// Public home page
app.get("/", (req, res) => {
    res.sendFile(path.join(websitePath, "main.html"));
});

// Administrator login
app.post("/admin/login", (req, res, next) => {
    console.log("DEBUG: Admin login route reached");
    const { username, password } = req.body || {};

    if (
        typeof username !== "string" ||
        typeof password !== "string" ||
        !process.env.ADMIN_USERNAME ||
        !process.env.ADMIN_PASSWORD
    ) {
        return res.status(401).json({
            message: "Invalid username or password."
        });
    }

    if (
        username !== process.env.ADMIN_USERNAME ||
        password !== process.env.ADMIN_PASSWORD
    ) {
        return res.status(401).json({
            message: "Invalid username or password."
        });
    }

    // Regenerate the session after successful login.
    req.session.regenerate((error) => {
        if (error) return next(error);

        req.session.isAdmin = true;

        req.session.save((saveError) => {
            if (saveError) return next(saveError);

            res.json({ message: "Login successful." });
        });
    });
});

// Administrator logout
app.post("/admin/logout", requireAdmin, (req, res, next) => {
    req.session.destroy((error) => {
        if (error) return next(error);

        res.clearCookie("eventease.sid", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict"
        });

        res.json({ message: "Logged out successfully." });
    });
});

// Protect the management HTML page.
// This route must appear before express.static().
app.get("/bookings.html", requireAdmin, (req, res) => {
    res.sendFile(path.join(websitePath, "bookings.html"));
});

// READ: Get all bookings (admin only)
app.get("/bookings", requireAdmin, async (req, res) => {
    try {
        const result = await db.execute(
            "SELECT * FROM bookings ORDER BY id DESC"
        );

        res.json(result.rows);
    } catch (error) {
        console.error("Read bookings error:", error);
        res.status(500).json({
            message: "Could not load bookings."
        });
    }
});

// READ: Get one booking (admin only)
app.get("/booking/:id", requireAdmin, async (req, res) => {
    try {
        const result = await db.execute({
            sql: "SELECT * FROM bookings WHERE id = ?",
            args: [req.params.id]
        });

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Booking not found."
            });
        }

        res.json(result.rows[0]);
    } catch (error) {
        console.error("Read booking error:", error);
        res.status(500).json({
            message: "Could not load the booking."
        });
    }
});

// Validate booking details
function validateBooking(body) {
    if (!body || typeof body !== "object") return false;

    const { name, email, phone, eventType, date, guests } = body;

    return (
        typeof name === "string" &&
        name.trim().length >= 2 &&
        typeof email === "string" &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) &&
        typeof phone === "string" &&
        phone.trim().length >= 7 &&
        typeof eventType === "string" &&
        !!eventType.trim() &&
        typeof date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isSafeInteger(Number(guests)) &&
        Number(guests) >= 1
    );
}

// CREATE: Public customer booking submission
app.post("/booking", async (req, res) => {
    if (!validateBooking(req.body)) {
        return res.status(400).json({
            message: "Please provide valid booking details."
        });
    }

    const {
        name, email, phone, eventType,
        date, guests, package: packageName, message
    } = req.body;

    try {
        const result = await db.execute({
            sql: `INSERT INTO bookings
                (customer_name, email, phone, event_type,
                 event_date, guest_count, package_name, message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
                name.trim(),
                email.trim(),
                phone.trim(),
                eventType.trim(),
                date,
                Number(guests),
                typeof packageName === "string" ? packageName : "",
                typeof message === "string" ? message : ""
            ]
        });

        res.status(201).json({
            message: "Booking saved successfully!",
            id: result.lastInsertRowid
        });
    } catch (error) {
        console.error("Create booking error:", error);
        res.status(500).json({
            message: "Could not save the booking."
        });
    }
});

// UPDATE: Admin only
app.put("/booking/:id", requireAdmin, async (req, res) => {
    if (!validateBooking(req.body)) {
        return res.status(400).json({
            message: "Please provide valid booking details."
        });
    }

    const {
        name, email, phone, eventType,
        date, guests, package: packageName, message
    } = req.body;

    try {
        const result = await db.execute({
            sql: `UPDATE bookings SET
                customer_name = ?, email = ?, phone = ?,
                event_type = ?, event_date = ?, guest_count = ?,
                package_name = ?, message = ?
                WHERE id = ?`,
            args: [
                name.trim(),
                email.trim(),
                phone.trim(),
                eventType.trim(),
                date,
                Number(guests),
                typeof packageName === "string" ? packageName : "",
                typeof message === "string" ? message : "",
                req.params.id
            ]
        });

        if (Number(result.rowsAffected) === 0) {
            return res.status(404).json({
                message: "Booking not found."
            });
        }

        res.json({ message: "Booking updated successfully." });
    } catch (error) {
        console.error("Update booking error:", error);
        res.status(500).json({
            message: "Could not update the booking."
        });
    }
});

// DELETE: Admin only
app.delete("/booking/:id", requireAdmin, async (req, res) => {
    try {
        const result = await db.execute({
            sql: "DELETE FROM bookings WHERE id = ?",
            args: [req.params.id]
        });

        if (Number(result.rowsAffected) === 0) {
            return res.status(404).json({
                message: "Booking not found."
            });
        }

        res.json({ message: "Booking deleted successfully." });
    } catch (error) {
        console.error("Delete booking error:", error);
        res.status(500).json({
            message: "Could not delete the booking."
        });
    }
});

// Serve public website assets after protected routes
app.use(express.static(websitePath));

// Start only after configuration and database checks
async function startServer() {
    try {
        if (
            !process.env.SESSION_SECRET ||
            !process.env.ADMIN_USERNAME ||
            !process.env.ADMIN_PASSWORD
        ) {
            throw new Error(
                "Set SESSION_SECRET, ADMIN_USERNAME and ADMIN_PASSWORD in .env"
            );
        }

        if (
            process.env.NODE_ENV === "production" &&
            process.env.SESSION_SECRET.length < 32
        ) {
            throw new Error(
                "SESSION_SECRET must be at least 32 characters in production."
            );
        }

        await initializeDatabase();

        app.listen(PORT, "0.0.0.0", () => {
            console.log(`EventEase server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Could not start EventEase:", error.message);
        process.exitCode = 1;
    }
}

startServer();
