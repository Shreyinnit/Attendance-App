const path = require("path");
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");

const dbPath = path.join(__dirname, "attendance.db");
const db = new Database(dbPath);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'teacher' CHECK (role IN ('admin', 'teacher')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS school_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      division TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(name, division)
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      roll_number INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (class_id) REFERENCES school_classes(id) ON DELETE RESTRICT,
      UNIQUE(class_id, roll_number)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late')),
      marked_by INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (marked_by) REFERENCES teachers(id) ON DELETE RESTRICT,
      UNIQUE(student_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS promotion_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      from_class_id INTEGER NOT NULL,
      to_class_id INTEGER NOT NULL,
      promoted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      promoted_by INTEGER NOT NULL,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (from_class_id) REFERENCES school_classes(id) ON DELETE RESTRICT,
      FOREIGN KEY (to_class_id) REFERENCES school_classes(id) ON DELETE RESTRICT,
      FOREIGN KEY (promoted_by) REFERENCES teachers(id) ON DELETE RESTRICT
    );
  `);

  const adminUser = db.prepare("SELECT id FROM teachers WHERE username = ?").get("admin");
  if (!adminUser) {
    const hash = bcrypt.hashSync("admin123", 10);
    db.prepare(
      "INSERT INTO teachers (full_name, username, password_hash, role) VALUES (?, ?, ?, ?)"
    ).run("School Admin", "admin", hash, "admin");
  }
}

module.exports = {
  db,
  initDatabase,
};
