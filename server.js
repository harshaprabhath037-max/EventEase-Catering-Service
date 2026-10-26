
require("dotenv").config();

const express = require("express");
const path = require("path");
const { db, initializeDatabase } = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;
const websitePath = path.join(__dirname, "My_Resturent");

app.use(express.json());
app.use(express.static(websitePath));

app.get("/", (req, res) => {
    res.sendFile(path.join(websitePath, "main.html"));
});

// READ: Get all bookings
app.get("/bookings", async (req, res) => {
    try {
        const result = await db.execute(
            "SELECT * FROM bookings ORDER BY id DESC"
        );

        res.json(result.rows);
    } catch (error) {
        console.error("Read bookings error:", error);
        res.status(500).json({ message: "Could not load bookings." });
    }
});

// READ: Get one booking
app.get("/booking/:id", async (req, res) => {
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
        res.status(500).json({ message: "Could not load the booking." });
    }
});

// Validate booking details
function validateBooking(body) {
    const {
        name, email, phone, eventType, date, guests
    } = body;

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

// CREATE: Save a new booking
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

// UPDATE: Edit an existing booking
app.put("/booking/:id", async (req, res) => {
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

// DELETE: Remove a booking
app.delete("/booking/:id", async (req, res) => {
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

// Start only after the Turso table is ready
async function startServer() {
    try {
        await initializeDatabase();

        app.listen(PORT, "0.0.0.0", () => {
            console.log(`EventEase server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Could not start EventEase:", error);
        process.exitCode = 1;
    }
}

startServer();
