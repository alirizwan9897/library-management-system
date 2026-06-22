const express = require("express");
const cors = require("cors");
const path = require("path");
const db = require("./db");

const app = express();
app.use(cors());
app.use(express.json());

/* ---------------- AUTH HELPERS ---------------- */

const gmailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/;
const isValidGmail = (email) => gmailRegex.test(String(email || "").trim());

const requireAdmin = (req, res, next) => {
  const role = req.headers["x-user-role"];
  if (!role || role !== "admin") {
    return res.status(403).json({ error: "Admin privileges required" });
  }
  next();
};

const requireAdminOrStaff = (req, res, next) => {
  const role = req.headers["x-user-role"];
  if (!role || (role !== "admin" && role !== "staff")) {
    return res.status(403).json({ error: "Admin or staff privileges required" });
  }
  next();
};

/* ---------------- LOGIN ---------------- */

app.post("/login", (req, res) => {
  const { email, password } = req.body;

  if (!isValidGmail(email)) {
    return res.status(400).json({ message: "Valid Gmail Account required" });
  }

  db.query(
    "SELECT * FROM users WHERE email=? AND password=?",
    [email, password],
    (err, result) => {
      if (err) return res.status(500).json({ message: "Server error" });

      if (result.length > 0) {
        res.json(result[0]); // ✅ user object
        console.log("Login successful for:", email);
      } else {
        res.json({ message: "Invalid Login" });
      }
    }
  );
});

/* ---------------- REGISTER ---------------- */
app.post("/register", (req, res) => {  const { name, email, password, role, enrollment_no } = req.body;

  // ✅ validation
  if (!name || !email || !password || !role || !enrollment_no) {
    return res.status(400).send({ error: "All fields including enrollment no are required" });
  }

  if (!isValidGmail(email)) {
    return res.status(400).send({ error: "Valid Gmail Account required" });
  }

  // ✅ check duplicate email or enrollment
  db.query(
    "SELECT * FROM users WHERE email=? OR enrollment_no=?",
    [email, enrollment_no],
    (err, result) => {
      if (err) return res.status(500).send({ error: err.message });

      if (result.length > 0) {
        return res.status(400).send({
          error: "Email or Enrollment Number already exists"
        });
      }

      // ✅ insert if unique
      db.query(
        "INSERT INTO users (name,email,password,role,enrollment_no) VALUES (?,?,?,?,?)",
        [name, email, password, role, enrollment_no],
        (err) => {
          if (err) return res.status(500).send({ error: err.message });

          res.send({ message: "Member Registered Successfully" });
        }
      );
    }
  );
});
/* ---------------- BOOKS ---------------- */
app.get("/books", (req, res) => {
  const availableOnly = req.query.available === "true";
  const search = (req.query.search || "").trim();
  const params = [];
  let query = "SELECT * FROM books";

  const filters = [];
  if (availableOnly) {
    filters.push("available > 0");
  }

  if (search) {
    filters.push("(title LIKE ? OR author LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  if (filters.length > 0) {
    query += " WHERE " + filters.join(" AND ");
  }

  db.query(query, params, (err, result) => {
    if (err) {
      console.log("DB ERROR:", err);
      return res.json([]);
    }

    const books = result.map(book => ({
      ...book,
      status: Number(book.available) > 0 ? "Available" : "Unavailable"
    }));

    res.json(books);
  });
});

/* ADD BOOK */
app.post("/books", requireAdmin, (req, res) => {
  const { title, author, available } = req.body;

  if (!title || !author) {
    return res.status(400).json({ error: "Title and author required" });
  }

  db.query(
    "INSERT INTO books (title,author,available) VALUES (?,?,?)",
    [title, author, available],
    (err) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "Book Added" });
    }
  );
});

/* DELETE BOOK */
app.delete("/books/:id", requireAdmin, (req, res) => {
  const { id } = req.params;

  db.query("DELETE FROM books WHERE id=?", [id], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Book not found" });
    }

    res.json({ message: "Book Deleted" });
  });
});

 
/* ---------------- ISSUE BOOK ---------------- */

app.post("/issue", (req, res) => {
  const { user_id, book_id } = req.body;

  // Step 1: check available quantity
  db.query(
    "SELECT * FROM books WHERE id=?",
    [book_id],
    (err, result) => {

      if (err) {
        return res.status(500).send({ error: err.message });
      }

      if (result.length === 0) {
        return res.status(404).send({ error: "Book not found" });
      }

      const book = result[0];

      // no stock left
      if (book.available <= 0) {
        return res.status(400).send({
          error: "Unavailable"
        });
      }

      // Step 2: issue dates
      const issueDate = new Date();

      const dueDate = new Date();
      dueDate.setDate(issueDate.getDate() + 14);

      // Step 3: insert issued book
      db.query(
        "INSERT INTO issued_books (user_id, book_id, status, issued_at, due_date) VALUES (?,?,?,?,?)",
        [user_id, book_id, "issued", issueDate, dueDate],
        (err) => {

          if (err) {
            return res.status(500).send({ error: err.message });
          }

          // Step 4: reduce quantity
          db.query(
            "UPDATE books SET available = available - 1 WHERE id=?",
            [book_id],
            (err2) => {

              if (err2) {
                return res.status(500).send({ error: err2.message });
              }

              res.json({
                message: "Book Issued Successfully"
              });
            }
          );
        }
      );
    }
  );
});
/* ---------------- RETURN BOOK ---------------- */

app.post("/return", (req, res) => {
  const { id } = req.body;

  // find issued book
  db.query(
    "SELECT * FROM issued_books WHERE id=?",
    [id],
    (err, result) => {

      if (err) {
        return res.status(500).send({ error: err.message });
      }

      if (result.length === 0) {
        return res.send({ error: "Invalid Issue ID" });
      }

      const book_id = result[0].book_id;

      // update status
      db.query(
        "UPDATE issued_books SET status='returned' WHERE id=?",
        [id],
        (err) => {

          if (err) {
            return res.status(500).send({ error: err.message });
          }

          // increase quantity
          db.query(
            "UPDATE books SET available = available + 1 WHERE id=?",
            [book_id],
            (err) => {

              if (err) {
                return res.status(500).send({ error: err.message });
              }

              res.send({ message: "Book Returned Successfully" });
            }
          );
        }
      );
    }
  );
});
/* ---------------- ISSUED BOOKS LIST ---------------- */
app.get("/issued", (req, res) => {
  const query = `
    SELECT ib.id,
           ib.book_id,
           b.title AS book_title,
           b.author AS book_author,
           ib.user_id,
           u.name AS user_name,
           ib.status,
           ib.issued_at,
           ib.due_date
    FROM issued_books ib
    LEFT JOIN books b ON b.id = ib.book_id
    LEFT JOIN users u ON u.id = ib.user_id
    WHERE ib.status='issued'
    ORDER BY ib.issued_at DESC
  `;

  db.query(query, (err, result) => {
    if (err) {
      console.log("DB ERROR:", err);
      return res.json([]);
    }

    res.json(result); // ✅ Always return JSON
  });
});

/* ---------------- STATIC FILES ---------------- */

app.use(express.static(path.join(__dirname, "../Frontend")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "../Frontend/index.html"));
});

/* ---------------- START SERVER ---------------- */

app.listen(4000, () => {
  console.log("Server running on port 4000");
});