const { query } = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const SECRET = process.env.JWT_SECRET || "lostfound_secret_key_2024";

const passwordRules = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireNumber: true,
  requireSpecial: true,
};

const validatePassword = (password) => {
  const errors = [];

  if (password.length < passwordRules.minLength)
    errors.push(`At least ${passwordRules.minLength} characters long`);

  if (passwordRules.requireUppercase && !/[A-Z]/.test(password))
    errors.push("At least one uppercase letter (A-Z)");

  if (passwordRules.requireLowercase && !/[a-z]/.test(password))
    errors.push("At least one lowercase letter (a-z)");

  if (passwordRules.requireNumber && !/[0-9]/.test(password))
    errors.push("At least one number (0-9)");

  if (
    passwordRules.requireSpecial &&
    !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)
  )
    errors.push("At least one special character (!@#$%^&*...)");

  return errors;
};

// ===================== SIGNUP =====================

exports.signup = async (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ message: "All fields are required" });
  }

  const allowedRoles = ["user", "admin"];
  const assignedRole = allowedRoles.includes(role) ? role : "user";

  const passwordErrors = validatePassword(password);
  if (passwordErrors.length > 0) {
    return res.status(400).json({
      message: "Weak password. Please follow the rules:",
      errors: passwordErrors,
    });
  }

  try {
    // Check if email already registered for this role
    const checkUser = await query`
      SELECT user_id FROM users
      WHERE email = ${email.toLowerCase().trim()} AND role = ${assignedRole}
    `;

    if (checkUser.recordset.length > 0) {
      return res
        .status(400)
        .json({ message: "Email already registered for this role" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await query`
      INSERT INTO users (name, email, password, role)
      VALUES (
        ${name.trim()},
        ${email.toLowerCase().trim()},
        ${hashedPassword},
        ${assignedRole}
      )
    `;

    res.status(201).json({ message: "User registered successfully" });
  } catch (err) {
    console.error("Signup error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};

// ===================== LOGIN  =====================

exports.login = async (req, res) => {
  const { email, password, role } = req.body;

  if (!email || !password || !role) {
    return res.status(400).json({ message: "All fields are required" });
  }

  const allowedRoles = ["user", "admin"];
  if (!allowedRoles.includes(role)) {
    return res.status(400).json({ message: "Invalid role" });
  }

  try {
    const result = await query`
      SELECT user_id, name, email, password, role, is_banned
      FROM users
      WHERE email = ${email.toLowerCase().trim()} AND role = ${role}
    `;

    if (result.recordset.length === 0) {
      return res
        .status(400)
        .json({ message: "No account found for this email and role" });
    }

    const user = result.recordset[0];

    // ── BAN CHECK ─────────────────────────────────────────────────────────────
    if (user.is_banned) {
      return res.status(403).json({
        message: "Your account has been banned. Please contact the administrator.",
      });
    }
    // ─────────────────────────────────────────────────────────────────────────

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Incorrect password" });
    }

    // generating token
    const token = jwt.sign(
      { id: user.user_id, role: user.role },
      SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      message: "Login successful",
      token,               
      user: {
        id: user.user_id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ message: "Server error", error: err.message });
  }
};