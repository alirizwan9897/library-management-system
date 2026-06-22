const API = "http://localhost:4000";

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem("user"));
  } catch {
    return null;
  }
}

function ensureAuthenticated() {
  const user = getCurrentUser();
  if (!user || !user.role) {
    window.location.href = "login.html";
    return null;
  }
  return user;
}

function requireAdmin() {
  const user = ensureAuthenticated();
  if (!user) return null;
  if (user.role !== "admin") {
    alert("Admin privileges are required to perform this action.");
    return null;
  }
  return user;
}

function requireAdminOrStaff() {
  const user = ensureAuthenticated();
  if (!user) return null;
  if (user.role !== "admin" && user.role !== "staff") {
    alert("Admin or staff privileges are required to perform this action.");
    return null;
  }
  return user;
}

/* LOGIN */
async function login() {
  const email = document.getElementById("email").value;
  const password = document.getElementById("password").value;

  if (!isValidGmail(email)) {
    return alert("Valid Gmail Account");
  }

  const res = await fetch(API + "/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });

  const data = await res.json();

  if (data.id) {
    localStorage.setItem("user", JSON.stringify(data));
    window.location.href = "dashboard.html";
  } else {
    alert(data.message || "Invalid login");
  }
}
function showUserInfo() {
  const user = JSON.parse(localStorage.getItem("user"));

  if (!user) return;

  document.getElementById("userRole").innerText = user.role || "";
  document.getElementById("userEmail").innerText = user.email || "";
}
//signup
async function signup() {
  const name = document.getElementById("name").value.trim();
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value.trim();
  const enrollment_no = document.getElementById("enrollment").value.trim();
  const role = document.getElementById("role").value;

  if (!name || !email || !password || !enrollment_no) {
    return alert("All fields are required");
  }

  const res = await fetch("http://localhost:4000/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ name, email, password, role, enrollment_no })
  });

  const data = await res.json();

  if (!res.ok) {
    return alert(data.error || "Signup failed");
  }

  alert("Signup Successful");

  // redirect to login
  window.location.href = "login.html";
}
/* REGISTER */
async function register() {
  alert("Member registration is restricted to admin users. Please login as admin first.");
}

/* BOOKS */
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isValidGmail(email) {
  return /^[a-zA-Z0-9._%+-]+@gmail\.com$/.test(String(email || "").trim());
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

async function getBooks(available = false, search = "") {
  try {
    const params = new URLSearchParams();
    if (available) params.set("available", "true");
    if (search) params.set("search", search.trim());

    const url = API + "/books" + (params.toString() ? `?${params.toString()}` : "");
    const res = await fetch(url);
    const books = await res.json();
    const table = document.getElementById("books");

    if (!table) return;

    const normalizedSearch = (search || "").trim().toLowerCase();
    const booksWithHighlight = books.map(book => {
      const title = String(book.title || "");
      const author = String(book.author || "");
      const titleLower = title.toLowerCase();
      const authorLower = author.toLowerCase();
      const isMatch = normalizedSearch && (titleLower.includes(normalizedSearch) || authorLower.includes(normalizedSearch));
      const regex = normalizedSearch ? new RegExp(escapeRegExp(normalizedSearch), "gi") : null;
      return {
        ...book,
        highlightedTitle: isMatch && regex ? title.replace(regex, match => `<span class="highlight-text">${match}</span>`) : title,
        highlightedAuthor: isMatch && regex ? author.replace(regex, match => `<span class="highlight-text">${match}</span>`) : author,
        isMatch,
        score: normalizedSearch ? ((titleLower.includes(normalizedSearch) ? 2 : 0) + (authorLower.includes(normalizedSearch) ? 1 : 0)) : 0
      };
    });
    

    booksWithHighlight.sort((a, b) => b.score - a.score);

    table.innerHTML = booksWithHighlight.map(book => {
      const qty = book.available != null ? Number(book.available) : "N/A";
      const status = qty === "N/A" ? "Unknown" : qty <= 0 ? "Unavailable" : "Available";
      const rowClass = book.isMatch ? "highlight-row" : "";
      return `
        <tr class="${rowClass}">
          <td>${book.id}</td>
          <td>${book.highlightedTitle}</td>
          <td>${book.highlightedAuthor}</td>
          <td>${qty}</td>
          <td>${status}</td>
          <td></td>
          <td></td>
        </tr>
      `;
    }).join("");
  } catch (error) {
    alert("Unable to load books: " + error.message);
  }
}

async function addBook() {
  const user = requireAdmin();
  if (!user) return;

  const title = document.getElementById("title").value.trim();
  const author = document.getElementById("author").value.trim();
  const qty = document.getElementById("qty").value;

  if (!title || !author || !qty) {
    return alert("Title, author, and quantity are required.");
  }

  const res = await fetch(API + "/books", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-User-Role": user.role
    },
    body: JSON.stringify({ title, author, available: qty })
  });

  const data = await res.json();
  if (!res.ok) {
    return alert(data.error || "Failed to add book.");
  }

  alert(data.message || "Book added.");
  document.getElementById("title").value = "";
  document.getElementById("author").value = "";
  document.getElementById("qty").value = "";
  getBooks();
}

async function deleteBook() {
  const user = requireAdmin();
  if (!user) return;

  const id = document.getElementById("deleteId").value.trim();
  if (!id) return alert("Enter the book ID to delete.");

  const confirmed = confirm(`Are you sure you want to delete book ID ${id}? This action cannot be undone.`);
  if (!confirmed) return;

  const res = await fetch(API + "/books/" + id, {
    method: "DELETE",
    headers: {
      "X-User-Role": user.role
    }
  });

  const data = await res.json();
  if (!res.ok) {
    return alert(data.error || "Failed to delete book.");
  }

  alert(data.message || "Book deleted.");
  document.getElementById("deleteId").value = "";
  getBooks();
}

function showAvailableBooks() {
  const search = document.getElementById("bookSearch")?.value || "";
  getBooks(true, search);
}

function searchBooks() {
  const search = document.getElementById("bookSearch")?.value || "";
  getBooks(false, search);
}

function clearBookSearch() {
  const searchInput = document.getElementById("bookSearch");
  if (searchInput) searchInput.value = "";
  getBooks();
}
/*
async function registerMember() {
  const user = requireAdminOrStaff();
  if (!user) return;

  const name = document.getElementById("memberName").value.trim();
  const email = document.getElementById("memberEmail").value.trim();
  const password = document.getElementById("memberPassword").value.trim();
  const role = document.getElementById("memberRole").value;

  if (!name || !email || !password) {
    return alert("Name, email, and password are required.");
  }

  if (!isValidGmail(email)) {
    return alert("Valid Gmail Account");
  }

  const res = await fetch(API + "/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-User-Role": user.role
    },
    body: JSON.stringify({ name, email, password, role })
  });

  const data = await res.json();
  if (!res.ok) {
    return alert(data.error || "Failed to register member.");
  }

  alert(data.message || "Member registered.");
  document.getElementById("memberName").value = "";
  document.getElementById("memberEmail").value = "";
  document.getElementById("memberPassword").value = "";
}
*/

async function registerMember() {
  const user = requireAdminOrStaff();
  if (!user) return;

  const name = document.getElementById("memberName").value.trim();
  const email = document.getElementById("memberEmail").value.trim();
  const password = document.getElementById("memberPassword").value.trim();
  const role = document.getElementById("memberRole").value;
  const enrollment_no = document.getElementById("memberEnrollment").value.trim();

  if (!name || !email || !password || !enrollment_no) {
    return alert("All fields including enrollment number are required.");
  }

  const res = await fetch(API + "/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-User-Role": user.role
    },
    body: JSON.stringify({ name, email, password, role, enrollment_no })
  });

  const data = await res.json();

  if (!res.ok) {
    return alert(data.error);
  }

  alert(data.message);
}

async function issueBook() {
  const book_id = document.getElementById("issueBookId").value.trim();
  const user_id = document.getElementById("issueUserId").value.trim();

  if (!book_id || !user_id) {
    return alert("Book ID and Student ID are required.");
  }

  const res = await fetch(API + "/issue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id, book_id })
  });

  const data = await res.json();
  if (!res.ok) {
    return alert(data.error || "Unable to issue book.");
  }

  alert(data.message || "Book issued successfully.");
  if (document.getElementById("books")) {
    getBooks();
  }
  if (document.getElementById("issuedBooks")) {
    getIssuedBooks();
  }
}
//get issued books
async function getIssuedBooks() {
  try {
    const res = await fetch(API + "/issued-books");
    const data = await res.json();

    const table = document.getElementById("issuedTable");
    table.innerHTML = ""; // clear old data

    data.forEach((book) => {
      const row = `
        <tr>
          <td>${book.id}</td>
          <td>${book.book_id}</td>
          <td>${book.title}</td>
          <td>${book.author}</td>
          <td>${book.user_id}</td>
          <td>${book.student_name}</td>
          <td>${book.status}</td>
          <td>${book.issued_at || "-"}</td>
          <td>${book.due_date || "-"}</td>
        </tr>
      `;
      table.innerHTML += row;
    });

  } catch (err) {
    alert("Error loading issued books");
    console.log(err);
  }
}

async function returnBook() {
  const id = document.getElementById("returnId").value.trim();

  if (!id) {
    return alert("Issued record ID is required.");
  }

  const res = await fetch(API + "/return", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id })
  });

  const data = await res.text();
  alert(data);
}

async function getIssuedBooks() {
  try {
    const res = await fetch(API + "/issued"); // ✅ matches backend route
    if (!res.ok) throw new Error("Server error");

    const issues = await res.json();
    const table = document.getElementById("issuedBooks");

    if (!table) return;
    if (!Array.isArray(issues) || issues.length === 0) {
      table.innerHTML = `<tr><td colspan="9">No currently assigned books.</td></tr>`;
      return;
    }

    table.innerHTML = issues.map(issue => {
      const issuedAt = formatDate(issue.issued_at);
      const dueDate = formatDate(issue.due_date);
      return `
        <tr>
          <td>${issue.id}</td>
          <td>${issue.book_id}</td>
          <td>${issue.book_title || ""}</td>
          <td>${issue.book_author || ""}</td>
          <td>${issue.user_id}</td>
          <td>${issue.user_name || ""}</td>
          <td>${issue.status}</td>
          <td>${issuedAt}</td>
          <td>${dueDate}</td>
        </tr>
      `;
    }).join("");
  } catch (error) {
    alert("Unable to load issued books: " + error.message);
  }
}

//Auto load books and user info on dashboard
window.onload = function () {
  getIssuedBooks();
};

function logout() {
  localStorage.removeItem("user");
  window.location.href = "login.html";
}

window.addEventListener("DOMContentLoaded", () => {
  const user = getCurrentUser();
  if (!user) {
    if (document.getElementById("books") || document.getElementById("adminBooksCard") || document.getElementById("adminRegisterCard")) {
      window.location.href = "login.html";
    }
    return;
  }

  if (user.role !== "admin") {
    const adminBooks = document.getElementById("adminBooksCard");
    if (adminBooks) adminBooks.style.display = "none";
  }

  if (user.role !== "admin" && user.role !== "staff") {
    const adminRegister = document.getElementById("adminRegisterCard");
    if (adminRegister) adminRegister.style.display = "none";
    const issuedCard = document.getElementById("issuedBooksCard");
    if (issuedCard) issuedCard.style.display = "none";
  }
showUserInfo();
  if (document.getElementById("books")) {
    getBooks();
  }

  if (document.getElementById("issuedBooks")) {
    getIssuedBooks();
  }
});
