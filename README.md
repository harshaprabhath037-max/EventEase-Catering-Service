# EventEase Catering Service

## 1. Project Overview

EventEase Catering Service is a web-based catering service management system developed to simplify customer registration, event booking and booking management.

The system allows customers to create accounts, log in and submit catering bookings. Administrators can manage customer bookings through an administrative interface.

## 2. Project Objectives

- Develop a web-based catering service management system.
- Allow customers to register and log in securely.
- Enable customers to submit and view event bookings.
- Provide administrators with booking management facilities.
- Store application data in a database.

## 3. Technologies Used

**Frontend**
- HTML5
- CSS3
- JavaScript

**Backend**
- Node.js
- Express.js

**Database**
- Turso (libSQL / SQLite-compatible database)

**Other Libraries**
- `@libsql/client`
- `bcryptjs`
- `express-session`
- `dotenv`
- `better-sqlite3` (used by the local-to-Turso migration script)

## 4. Main Features

### Customer Features
- Customer registration
- Customer login and logout
- Submit catering bookings
- View personal bookings

### Administrator Features
- Administrator login
- View all bookings
- Manage booking information
- Update booking status

### Booking Information
- Customer name and contact details
- Event date
- Number of guests
- Event type
- Catering package
- Additional message
- Booking status

## 5. Project Structure

```text
EventEase-Catering-Service/
│
├── My_Resturent/
│   ├── main.html
│   ├── bookings.html
│   ├── customer-bookings.html
│   ├── customer-login.html
│   ├── login.html
│   ├── register.html
│   ├── script.js
│   ├── style.css
│   └── eventease-logo.png
│
├── database.js
├── server.js
├── migrate-to-turso.js
├── package.json
├── package-lock.json
├── .gitignore
└── README.md
```

## 6. Installation and Setup

### Prerequisites
- Node.js
- npm
- A Turso database account and database credentials

### Step 1: Clone the repository

```bash
git clone https://github.com/harshaprabhath037-max/EventEase-Catering-Service.git
```

### Step 2: Navigate to the project folder

```bash
cd EventEase-Catering-Service
```

### Step 3: Install dependencies

```bash
npm install
```

### Step 4: Configure environment variables

Create a `.env` file in the project root directory.

Add your own Turso database credentials:

```env
TURSO_DATABASE_URL=your_turso_database_url
TURSO_AUTH_TOKEN=your_turso_auth_token
```

Do not share or upload your actual credentials.

### Step 5: Start the application

```bash
npm start
```

### Step 6: Open the website

Visit:

```text
http://localhost:3000/main.html
```

## 7. Database Design

The application uses the following database tables:

- `customers` – stores registered customer account information.
- `bookings` – stores event booking information.
- `sessions` – stores login session information.

The booking table stores customer contact information directly. There is currently no declared foreign-key relationship between the customers and bookings tables.

## 8. GitHub Repository

[EventEase Catering Service](https://github.com/harshaprabhath037-max/EventEase-Catering-Service)

## 9. Developer

**Name:** Harsha Prabath  
**Registration Number:** EG/2023/5928  
**Degree Programme:** B.Sc. Engineering in Electrical and Information Engineering  
**University:** University of Ruhuna

## 10. Conclusion

EventEase Catering Service demonstrates the development of a web-based application using frontend technologies, a Node.js backend and a database. The project provides a foundation for managing customer accounts and catering event bookings through a centralized system.