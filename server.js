const path = require("path");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const dayjs = require("dayjs");
const { db, initDatabase } = require("./db");

initDatabase();

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const isProduction = process.env.NODE_ENV === "production";

if (isProduction) {
  // Required when running behind a reverse proxy (Render/Railway/Fly).
  app.set("trust proxy", 1);
}

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "attendance-app-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 1000 * 60 * 60 * 8,
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
    },
  })
);

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.message = req.session.message || null;
  delete req.session.message;
  next();
});

function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.redirect("/login");
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user || req.session.user.role !== "admin") {
    req.session.message = { type: "error", text: "Admin access required." };
    return res.redirect("/");
  }
  next();
}

function parseClassId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isNaN(id) ? null : id;
}

app.get("/login", (req, res) => {
  if (req.session.user) return res.redirect("/");
  return res.render("login");
});

app.post("/login", (req, res) => {
  const username = (req.body.username || "").trim();
  const password = req.body.password || "";

  const teacher = db
    .prepare("SELECT id, full_name, username, password_hash, role FROM teachers WHERE username = ?")
    .get(username);

  if (!teacher || !bcrypt.compareSync(password, teacher.password_hash)) {
    req.session.message = { type: "error", text: "Invalid username or password." };
    return res.redirect("/login");
  }

  req.session.user = {
    id: teacher.id,
    fullName: teacher.full_name,
    username: teacher.username,
    role: teacher.role,
  };

  return res.redirect("/");
});

app.post("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/login");
  });
});

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/", requireAuth, (req, res) => {
  const totalStudents = db.prepare("SELECT COUNT(*) AS count FROM students WHERE is_active = 1").get().count;
  const totalTeachers = db.prepare("SELECT COUNT(*) AS count FROM teachers").get().count;
  const totalClasses = db.prepare("SELECT COUNT(*) AS count FROM school_classes").get().count;
  const today = dayjs().format("YYYY-MM-DD");

  const attendanceToday = db
    .prepare(
      `
      SELECT
        SUM(CASE WHEN status = 'Present' THEN 1 ELSE 0 END) AS present_count,
        SUM(CASE WHEN status = 'Absent' THEN 1 ELSE 0 END) AS absent_count,
        SUM(CASE WHEN status = 'Late' THEN 1 ELSE 0 END) AS late_count
      FROM attendance
      WHERE attendance_date = ?
      `
    )
    .get(today);

  return res.render("dashboard", {
    stats: {
      totalStudents,
      totalTeachers,
      totalClasses,
      presentToday: attendanceToday.present_count || 0,
      absentToday: attendanceToday.absent_count || 0,
      lateToday: attendanceToday.late_count || 0,
    },
    today,
  });
});

app.get("/teachers", requireAuth, requireAdmin, (req, res) => {
  const teachers = db
    .prepare("SELECT id, full_name, username, role, created_at FROM teachers ORDER BY created_at DESC")
    .all();

  res.render("teachers", { teachers });
});

app.post("/teachers", requireAuth, requireAdmin, (req, res) => {
  const fullName = (req.body.fullName || "").trim();
  const username = (req.body.username || "").trim().toLowerCase();
  const password = req.body.password || "";
  const role = req.body.role === "admin" ? "admin" : "teacher";

  if (!fullName || !username || password.length < 6) {
    req.session.message = {
      type: "error",
      text: "Provide full name, username, and password (min 6 chars).",
    };
    return res.redirect("/teachers");
  }

  try {
    const hash = bcrypt.hashSync(password, 10);
    db.prepare("INSERT INTO teachers (full_name, username, password_hash, role) VALUES (?, ?, ?, ?)").run(
      fullName,
      username,
      hash,
      role
    );
    req.session.message = { type: "success", text: "Teacher account created." };
  } catch (error) {
    req.session.message = { type: "error", text: "Username already exists." };
  }

  return res.redirect("/teachers");
});

app.get("/classes", requireAuth, (req, res) => {
  const classes = db
    .prepare(
      `
      SELECT c.id, c.name, c.division, c.created_at,
             COUNT(s.id) AS student_count
      FROM school_classes c
      LEFT JOIN students s ON s.class_id = c.id AND s.is_active = 1
      GROUP BY c.id
      ORDER BY c.name, c.division
      `
    )
    .all();

  return res.render("classes", { classes });
});

app.post("/classes", requireAuth, (req, res) => {
  const name = (req.body.name || "").trim();
  const division = (req.body.division || "").trim().toUpperCase();

  if (!name || !division) {
    req.session.message = { type: "error", text: "Class and division are required." };
    return res.redirect("/classes");
  }

  try {
    db.prepare("INSERT INTO school_classes (name, division) VALUES (?, ?)").run(name, division);
    req.session.message = { type: "success", text: "Class added successfully." };
  } catch (error) {
    req.session.message = { type: "error", text: "That class/division already exists." };
  }

  return res.redirect("/classes");
});

app.post("/classes/:id/delete", requireAuth, (req, res) => {
  const classId = parseClassId(req.params.id);
  if (!classId) {
    req.session.message = { type: "error", text: "Invalid class." };
    return res.redirect("/classes");
  }

  const activeCount = db
    .prepare("SELECT COUNT(*) AS count FROM students WHERE class_id = ? AND is_active = 1")
    .get(classId).count;

  if (activeCount > 0) {
    req.session.message = {
      type: "error",
      text: "Cannot delete class with active students. Move or remove students first.",
    };
    return res.redirect("/classes");
  }

  db.prepare("DELETE FROM school_classes WHERE id = ?").run(classId);
  req.session.message = { type: "success", text: "Class removed." };
  return res.redirect("/classes");
});

app.get("/students", requireAuth, (req, res) => {
  const classes = db.prepare("SELECT id, name, division FROM school_classes ORDER BY name, division").all();
  const selectedClassId = parseClassId(req.query.classId) || (classes[0] && classes[0].id) || null;

  let students = [];
  if (selectedClassId) {
    students = db
      .prepare(
        `
        SELECT s.id, s.full_name, s.roll_number, s.is_active,
               c.name AS class_name, c.division AS class_division
        FROM students s
        JOIN school_classes c ON c.id = s.class_id
        WHERE s.class_id = ?
        ORDER BY s.is_active DESC, s.roll_number, s.full_name
        `
      )
      .all(selectedClassId);
  }

  return res.render("students", { classes, students, selectedClassId });
});

app.post("/students", requireAuth, (req, res) => {
  const fullName = (req.body.fullName || "").trim();
  const rollNumber = Number.parseInt(req.body.rollNumber, 10);
  const classId = parseClassId(req.body.classId);

  if (!fullName || Number.isNaN(rollNumber) || rollNumber <= 0 || !classId) {
    req.session.message = { type: "error", text: "Provide valid student details." };
    return res.redirect(`/students?classId=${classId || ""}`);
  }

  try {
    db.prepare("INSERT INTO students (full_name, roll_number, class_id) VALUES (?, ?, ?)").run(
      fullName,
      rollNumber,
      classId
    );
    req.session.message = { type: "success", text: "Student added successfully." };
  } catch (error) {
    req.session.message = {
      type: "error",
      text: "Roll number already exists in this class/division.",
    };
  }

  return res.redirect(`/students?classId=${classId}`);
});

app.post("/students/:id/delete", requireAuth, (req, res) => {
  const studentId = parseClassId(req.params.id);
  const classId = parseClassId(req.body.classId);

  if (!studentId) {
    req.session.message = { type: "error", text: "Invalid student." };
    return res.redirect("/students");
  }

  db.prepare("UPDATE students SET is_active = 0 WHERE id = ?").run(studentId);
  req.session.message = { type: "success", text: "Student marked inactive." };

  return res.redirect(`/students?classId=${classId || ""}`);
});

app.get("/attendance/mark", requireAuth, (req, res) => {
  const classes = db.prepare("SELECT id, name, division FROM school_classes ORDER BY name, division").all();
  const selectedClassId = parseClassId(req.query.classId) || (classes[0] && classes[0].id) || null;
  const selectedDate = dayjs(req.query.date || dayjs().format("YYYY-MM-DD")).format("YYYY-MM-DD");

  let students = [];
  if (selectedClassId) {
    students = db
      .prepare(
        `
        SELECT s.id, s.full_name, s.roll_number,
               COALESCE(a.status, 'Present') AS status
        FROM students s
        LEFT JOIN attendance a
          ON a.student_id = s.id
         AND a.attendance_date = ?
        WHERE s.class_id = ? AND s.is_active = 1
        ORDER BY s.roll_number, s.full_name
        `
      )
      .all(selectedDate, selectedClassId);
  }

  return res.render("attendance_mark", {
    classes,
    students,
    selectedClassId,
    selectedDate,
  });
});

app.post("/attendance/mark", requireAuth, (req, res) => {
  const classId = parseClassId(req.body.classId);
  const attendanceDate = dayjs(req.body.attendanceDate).format("YYYY-MM-DD");

  if (!classId || !attendanceDate || attendanceDate === "Invalid Date") {
    req.session.message = { type: "error", text: "Please select class and date." };
    return res.redirect("/attendance/mark");
  }

  const students = db
    .prepare("SELECT id FROM students WHERE class_id = ? AND is_active = 1")
    .all(classId);

  const upsertStmt = db.prepare(
    `
      INSERT INTO attendance (student_id, attendance_date, status, marked_by)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(student_id, attendance_date)
      DO UPDATE SET status = excluded.status,
                    marked_by = excluded.marked_by,
                    created_at = CURRENT_TIMESTAMP
    `
  );

  const saveAttendance = db.transaction(() => {
    for (const student of students) {
      const status = req.body[`status_${student.id}`] || "Present";
      const safeStatus = ["Present", "Absent", "Late"].includes(status) ? status : "Present";
      upsertStmt.run(student.id, attendanceDate, safeStatus, req.session.user.id);
    }
  });

  saveAttendance();
  req.session.message = { type: "success", text: "Attendance saved." };
  return res.redirect(`/attendance/mark?classId=${classId}&date=${attendanceDate}`);
});

app.get("/attendance/history", requireAuth, (req, res) => {
  const classes = db.prepare("SELECT id, name, division FROM school_classes ORDER BY name, division").all();
  const selectedClassId = parseClassId(req.query.classId) || (classes[0] && classes[0].id) || null;
  const selectedDate = dayjs(req.query.date || dayjs().format("YYYY-MM-DD")).format("YYYY-MM-DD");

  let records = [];
  if (selectedClassId) {
    records = db
      .prepare(
        `
        SELECT s.roll_number, s.full_name,
               COALESCE(a.status, 'Not Marked') AS status,
               t.full_name AS marked_by
        FROM students s
        LEFT JOIN attendance a
          ON a.student_id = s.id
         AND a.attendance_date = ?
        LEFT JOIN teachers t ON t.id = a.marked_by
        WHERE s.class_id = ? AND s.is_active = 1
        ORDER BY s.roll_number, s.full_name
        `
      )
      .all(selectedDate, selectedClassId);
  }

  return res.render("attendance_history", {
    classes,
    records,
    selectedClassId,
    selectedDate,
  });
});

app.get("/promote", requireAuth, (req, res) => {
  const classes = db.prepare("SELECT id, name, division FROM school_classes ORDER BY name, division").all();
  return res.render("promote", { classes });
});

app.post("/promote", requireAuth, (req, res) => {
  const fromClassId = parseClassId(req.body.fromClassId);
  const toClassId = parseClassId(req.body.toClassId);

  if (!fromClassId || !toClassId || fromClassId === toClassId) {
    req.session.message = { type: "error", text: "Choose valid source and target classes." };
    return res.redirect("/promote");
  }

  const students = db
    .prepare("SELECT id, roll_number FROM students WHERE class_id = ? AND is_active = 1")
    .all(fromClassId);

  if (students.length === 0) {
    req.session.message = { type: "error", text: "No active students found in source class." };
    return res.redirect("/promote");
  }

  const checkConflict = db.prepare(
    "SELECT id FROM students WHERE class_id = ? AND roll_number = ? LIMIT 1"
  );

  for (const student of students) {
    const conflict = checkConflict.get(toClassId, student.roll_number);
    if (conflict) {
      req.session.message = {
        type: "error",
        text: `Promotion blocked: roll no ${student.roll_number} already exists in target class.`,
      };
      return res.redirect("/promote");
    }
  }

  const promoteTx = db.transaction(() => {
    const moveStmt = db.prepare("UPDATE students SET class_id = ? WHERE id = ?");
    const logStmt = db.prepare(
      "INSERT INTO promotion_log (student_id, from_class_id, to_class_id, promoted_by) VALUES (?, ?, ?, ?)"
    );

    for (const student of students) {
      moveStmt.run(toClassId, student.id);
      logStmt.run(student.id, fromClassId, toClassId, req.session.user.id);
    }
  });

  promoteTx();

  req.session.message = {
    type: "success",
    text: `${students.length} students promoted successfully.`,
  };
  return res.redirect("/promote");
});

app.listen(PORT, HOST, () => {
  // eslint-disable-next-line no-console
  console.log(`Attendance app running on http://${HOST}:${PORT}`);
});
