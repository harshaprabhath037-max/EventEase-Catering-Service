
require("dotenv").config();

const express = require("express");
const bcrypt = require("bcryptjs");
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

function requireCustomer(req, res, next) {
    if (
        req.session &&
        req.session.isCustomer === true &&
        req.session.customerId
    ) {
        return next();
    }

    return res.status(401).json({
        message: "Please log in before making a booking.",
        loginRequired: true
    });
}


// Public home page
app.get("/", (req, res) => {
    res.sendFile(path.join(websitePath, "main.html"));
});
// Customer registration
app.post("/customer/register", async (req, res) => {
    const { name, email, phone, password } = req.body || {};

    if (
        typeof name !== "string" ||
        name.trim().length < 2 ||
        typeof email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof phone !== "string" ||
        phone.trim().length < 7 ||
        typeof password !== "string" ||
        password.length < 8
    ) {
        return res.status(400).json({
            message: "Enter a valid name, email, phone number, and password of at least 8 characters."
        });
    }

    try {
        const passwordHash = await bcrypt.hash(password, 12);

        await db.execute({
            sql: `INSERT INTO customers (name, email, phone, password_hash)
                  VALUES (?, ?, ?, ?)`,
            args: [
                name.trim(),
                email.trim().toLowerCase(),
                phone.trim(),
                passwordHash
            ]
        });

        return res.status(201).json({
            message: "Account created successfully. Please log in."
        });
    } catch (error) {
        if (String(error.message).toLowerCase().includes("unique")) {
            return res.status(409).json({
                message: "An account with this email already exists."
            });
        }

        console.error("Customer registration error:", error.message);

        return res.status(500).json({
            message: "Could not create the account. Please try again."
        });
    }
});

app.get("/session-info", (req, res) => {
    if (req.session?.isAdmin === true) {
        return res.json({ loggedIn: true, role: "admin" });
    }

    if (
        req.session?.isCustomer === true &&
        req.session?.customerId
    ) {
        return res.json({
            loggedIn: true,
            role: "customer",
            name: req.session.customerName
        });
    }

    return res.json({ loggedIn: false, role: "guest" });
});

// Customer login
app.post("/customer/login", async (req, res) => {
    const { email, password } = req.body || {};

    if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        !email.trim() ||
        !password
    ) {
        return res.status(400).json({
            message: "Please enter your email and password."
        });
    }

    try {
        const result = await db.execute({
            sql: `SELECT id, name, email, password_hash
                  FROM customers
                  WHERE email = ? COLLATE NOCASE`,
            args: [email.trim()]
        });

        const customer = result.rows[0];

        // Use the same message for unknown email and incorrect password.
        if (
            !customer ||
            !(await bcrypt.compare(password, customer.password_hash))
        ) {
            return res.status(401).json({
                message: "Invalid email or password."
            });
        }

        // Start a fresh session after successful authentication.
        req.session.regenerate((error) => {
            if (error) {
                console.error("Customer session error:", error.message);
                return res.status(500).json({
                    message: "Login failed. Please try again."
                });
            }

            req.session.isCustomer = true;
            req.session.customerId = Number(customer.id);
            req.session.customerName = customer.name;

            req.session.save((saveError) => {
                if (saveError) {
                    console.error(
                        "Customer session save error:",
                        saveError.message
                    );

                    return res.status(500).json({
                        message: "Login failed. Please try again."
                    });
                }

                return res.json({
    message: "Login successful.",
    redirect: "/main.html",
    role: "customer",
    customer: {
        name: customer.name,
        email: customer.email
    }
});
            });
        });
    } catch (error) {
        console.error("Customer login error:", error.message);

        return res.status(500).json({
            message: "Unable to log in right now. Please try again."
        });
    }
});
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

    
            res.json({
                message: "Login successful.",
                redirect: "/main.html",
                role: "admin"
            });
        });
    });
});


//Customer logout 
app.post("/customer/logout", requireCustomer, (req, res, next) => {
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
app.get("/route-test", (req, res) => {
    res.send("Express routes are working.");
});

 // READ: Get bookings belonging to the logged-in customer
app.get("/my-bookings", requireCustomer, async (req, res) => {
    try {
        const result = await db.execute({
            sql: `SELECT id, customer_name, event_type, event_date,
       guest_count, package_name, message, status, created_at
                  FROM bookings
                  WHERE customer_id = ?
                  ORDER BY id DESC`,
            args: [req.session.customerId]
        });

        return res.json(result.rows);
    } catch (error) {
        console.error("Read customer bookings error:", error);
        return res.status(500).json({
            message: "Could not load your bookings."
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

app.post("/booking/:id/accept", requireAdmin, async (req, res) => {
    try {
        const bookingId = Number(req.params.id);

        if (!Number.isSafeInteger(bookingId) || bookingId < 1) {
            return res.status(400).json({
                message: "Invalid booking ID."
            });
        }

        const result = await db.execute({
            sql: `
                UPDATE bookings
                SET status = 'Accepted'
                WHERE id = ? AND status = 'Pending'
            `,
            args: [bookingId]
        });

        if (Number(result.rowsAffected) === 0) {
            return res.status(409).json({
                message: "Booking not found or already accepted."
            });
        }

        res.json({
            message: `Booking #${bookingId} accepted successfully.`
        });
    } catch (error) {
        console.error("Accept booking error:", error);
        res.status(500).json({
            message: "Could not accept the booking."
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

function validateCustomerBooking(body) {
    if (!body || typeof body !== "object") {
        return false;
    }

    const { eventType, date, guests } = body;

    if (
        typeof eventType !== "string" ||
        !eventType.trim() ||
        typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isSafeInteger(Number(guests)) ||
        Number(guests) < 1
    ) {
        return false;
    }

    const parsedDate = new Date(`${date}T00:00:00Z`);

    return (
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date
    );
}


// CREATE: Public customer booking submission

app.post("/booking", requireCustomer, async (req, res) => {
    if (!validateCustomerBooking(req.body)) {
        return res.status(400).json({
            message: "Please provide valid booking details."
        });
    }

    const {
        eventType, date, guests,
        package: packageName, message
    } = req.body;

    try {
        // Get the registered customer from the database.
        const customerResult = await db.execute({
            sql: `SELECT id, name, email, phone
                  FROM customers
                  WHERE id = ?`,
            args: [req.session.customerId]
        });

        const customer = customerResult.rows[0];

        if (!customer) {
            return res.status(401).json({
                message: "Customer account not found. Please log in again.",
                loginRequired: true
            });
        }

        // Save the booking under the logged-in customer.
        const result = await db.execute({
            sql: `INSERT INTO bookings
                (customer_id, customer_name, email, phone,
                 event_type, event_date, guest_count,
                 package_name, message)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
                customer.id,
                customer.name,
                customer.email,
                customer.phone,
                eventType.trim(),
                date,
                Number(guests),
                typeof packageName === "string" ? packageName : "",
                typeof message === "string" ? message : ""
            ]
        });

        return res.status(201).json({
            message: "Booking saved successfully!",
            id: result.lastInsertRowid
        });
    } catch (error) {
        console.error("Create booking error:", error);
        return res.status(500).json({
            message: "Could not save the booking."
        });
    }
});


 // UPDATE: Customers can update their own bookings; admins can update any booking
app.put("/booking/:id", async (req, res) => {
    const isAdmin = req.session?.isAdmin === true;
    const isCustomer =
        req.session?.isCustomer === true &&
        req.session?.customerId;

    if (!isAdmin && !isCustomer) {
        return res.status(401).json({
            message: "Please log in to update a booking."
        });
    }

    // Customer form sends event details only.
    // Admin form sends complete customer and event details.
    const body = req.body || {};
    const eventType = body.eventType;
    const date = body.date;
    const guests = body.guests;
    const packageName = body.package;
    const message = body.message;

    if (
        typeof eventType !== "string" ||
        !eventType.trim() ||
        typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isSafeInteger(Number(guests)) ||
        Number(guests) < 1 ||
        Number(guests) > 100000
    ) {
        return res.status(400).json({
            message: "Please provide valid booking details."
        });
    }

    try {
        let result;

        if (isAdmin) {
            if (!validateBooking(body)) {
                return res.status(400).json({
                    message: "Please provide valid customer and booking details."
                });
            }

            result = await db.execute({
                sql: `UPDATE bookings SET
                    customer_name = ?, email = ?, phone = ?,
                    event_type = ?, event_date = ?, guest_count = ?,
                    package_name = ?, message = ?
                    WHERE id = ?`,
                args: [
                    body.name.trim(),
                    body.email.trim(),
                    body.phone.trim(),
                    eventType.trim(),
                    date,
                    Number(guests),
                    typeof packageName === "string" ? packageName : "",
                    typeof message === "string" ? message : "",
                    req.params.id
                ]
            });
        } else {
            // Customers may change only their own booking's event details.
            result = await db.execute({
                sql: `UPDATE bookings SET
                    event_type = ?, event_date = ?, guest_count = ?,
                    package_name = ?, message = ?
                    WHERE id = ? AND customer_id = ? AND status != 'Accepted'`,
                args: [
                    eventType.trim(),
                    date,
                    Number(guests),
                    typeof packageName === "string" ? packageName : "",
                    typeof message === "string" ? message : "",
                    req.params.id,
                    req.session.customerId
                ]
            });
        }

        if (Number(result.rowsAffected) === 0) {
            return res.status(404).json({
                message: "Booking not found or you do not have permission to update it."
            });
        }

        return res.json({
            message: "Booking updated successfully."
        });
    } catch (error) {
        console.error("Update booking error:", error);
        return res.status(500).json({
            message: "Could not update the booking."
        });
    }
});

// DELETE: Customers can delete their own bookings; admins can delete any booking
app.delete("/booking/:id", async (req, res) => {
    const isAdmin = req.session?.isAdmin === true;
    const isCustomer =
        req.session?.isCustomer === true &&
        req.session?.customerId;

    if (!isAdmin && !isCustomer) {
        return res.status(401).json({
            message: "Please log in to delete a booking."
        });
    }

    try {
        const result = isAdmin
            ? await db.execute({
                sql: "DELETE FROM bookings WHERE id = ?",
                args: [req.params.id]
            })
            : await db.execute({
                sql: "DELETE FROM bookings WHERE id = ? AND customer_id = ? AND status != 'Accepted'",
                args: [req.params.id, req.session.customerId]
            });

        if (Number(result.rowsAffected) === 0) {
            return res.status(404).json({
                message: "Booking not found or you do not have permission to delete it."
            });
        }

        return res.json({
            message: "Booking deleted successfully."
        });
    } catch (error) {
        console.error("Delete booking error:", error);
        return res.status(500).json({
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
