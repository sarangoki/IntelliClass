/**
 * IntelliClass — backend/config/db.js
 * MySQL connection pool using mysql2/promise.
 * Credentials are loaded from environment variables.
 *
 * Usage in future routes/controllers:
 *   const pool = require("../config/db");
 *   const [rows] = await pool.query("SELECT 1");
 */

const mysql = require("mysql2/promise");

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT || 3306,

    ssl: {
        rejectUnauthorized: false,
    },

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
});

/**
 * Test the database connection on boot.
 * Logs success or failure without crashing the process.
 */
async function testConnection() {
    try {
        const connection = await pool.getConnection();
        await connection.ping();
        connection.release();
        console.log("IntelliClass DB: connection established successfully.");
        return true;
    } catch (err) {
        console.error("IntelliClass DB: connection failed —", err.message);
        return false;
    }
}

module.exports = { pool, testConnection };
