// Signup.jsx

import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import "../App.css";

const RULES = { minLength: 8 };

const checkStrength = (password) => {
  if (!password) return { score: 0, label: "", color: "", hints: [], total: 5 };

  const checks = [
    { pass: password.length >= RULES.minLength, hint: `At least ${RULES.minLength} characters` },
    { pass: /[A-Z]/.test(password), hint: "One uppercase letter (A-Z)" },
    { pass: /[a-z]/.test(password), hint: "One lowercase letter (a-z)" },
    { pass: /[0-9]/.test(password), hint: "One number (0-9)" },
    { pass: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password), hint: "One special character" },
  ];

  const score = checks.filter((c) => c.pass).length;
  const hints = checks.filter((c) => !c.pass).map((c) => c.hint);
  const total = checks.length;
  const ratio = score / total;

  const [label, color] =
    ratio <= 0.2 ? ["Very Weak", "#f76a6a"] :
    ratio <= 0.4 ? ["Weak", "#f7a36a"] :
    ratio <= 0.6 ? ["Fair", "#f7c46a"] :
    ratio <= 0.8 ? ["Strong", "#6af7c8"] :
    ["Very Strong", "#27ae60"];

  return { score, label, color, hints, total };
};

function Signup() {
  const navigate = useNavigate();

  const [data, setData] = useState({
    name: "",
    email: "",
    password: "",
    role: "user"
  });

  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [strength, setStrength] = useState(checkStrength(""));
  const [showPwd, setShowPwd] = useState(false);

  const validate = () => {
    const err = {};

    if (!data.name.trim()) err.name = "Name is required";

    if (!data.email) err.email = "Email is required";
    else if (!/\S+@\S+\.\S+/.test(data.email))
      err.email = "Invalid email format";

    if (!data.password) err.password = "Password is required";
    else if (strength.score < strength.total)
      err.password = "Password doesn't meet all requirements";

    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;

    setData((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (name === "password") {
      setStrength(checkStrength(value));
    }
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    setLoading(true);

    try {
      const res = await fetch("http://localhost:5000/api/auth/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });

      const result = await res.json();

      if (!res.ok) {
        setErrors({ form: result.message || "Signup failed" });
        return;
      }

      navigate("/login");
    } catch {
      setErrors({ form: "Cannot connect to server. Is it running?" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-card">

        <span className="auth-logo">📦</span>

        <h2>Create Account</h2>
        <p className="auth-subtitle">
          Join the Lost & Found system
        </p>

        <div className="role-toggle">
          <button
            className={`role-btn ${data.role === "user" ? "active" : ""}`}
            onClick={() =>
              setData((p) => ({ ...p, role: "user" }))
            }
            type="button"
          >
            User
          </button>

          <button
            className={`role-btn ${data.role === "admin" ? "active" : ""}`}
            onClick={() =>
              setData((p) => ({ ...p, role: "admin" }))
            }
            type="button"
          >
            Admin
          </button>
        </div>

        {errors.form && (
          <div
            style={{
              marginBottom: 12,
              padding: "10px 14px",
              background: "rgba(247,106,106,0.1)",
              border: "1px solid rgba(247,106,106,0.25)",
              borderRadius: 8,
              color: "var(--accent-2)",
              fontSize: 13,
            }}
          >
            {errors.form}
          </div>
        )}

        <div className="field-group">

          <div className="field-wrap">
            <label className="field-label">Full Name</label>

            <input
              className="field-input"
              name="name"
              placeholder="John Doe"
              value={data.name}
              onChange={handleChange}
              autoComplete="name"
            />

            {errors.name && (
              <span className="field-error">
                {errors.name}
              </span>
            )}
          </div>

          <div className="field-wrap">
            <label className="field-label">Email</label>

            <input
              className="field-input"
              name="email"
              type="email"
              placeholder="you@example.com"
              value={data.email}
              onChange={handleChange}
              autoComplete="email"
            />

            {errors.email && (
              <span className="field-error">
                {errors.email}
              </span>
            )}
          </div>

          <div className="field-wrap">
            <label className="field-label">Password</label>

            <div style={{ position: "relative" }}>
              <input
                className="field-input"
                name="password"
                type={showPwd ? "text" : "password"}
                placeholder="••••••••"
                value={data.password}
                onChange={handleChange}
                autoComplete="new-password"
                style={{ paddingRight: 44 }}
              />

              <button
                type="button"
                onClick={() => setShowPwd((p) => !p)}
                style={{
                  position: "absolute",
                  right: 12,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-muted)",
                  fontSize: 18,
                  lineHeight: 1,
                  padding: 0,
                }}
                aria-label={
                  showPwd ? "Hide password" : "Show password"
                }
              >
                👁
              </button>
            </div>

            {data.password.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div className="strength-bar-wrap">
                  {Array.from({ length: strength.total }).map((_, i) => (
                    <div
                      key={i}
                      className="strength-seg"
                      style={{
                        background:
                          i < strength.score
                            ? strength.color
                            : undefined,
                      }}
                    />
                  ))}
                </div>

                <span
                  className="strength-label"
                  style={{ color: strength.color }}
                >
                  {strength.label}
                </span>

                {strength.hints.length > 0 && (
                  <ul className="strength-hints">
                    {strength.hints.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {errors.password && (
              <span className="field-error">
                {errors.password}
              </span>
            )}
          </div>
        </div>

        <button
          className="auth-submit"
          onClick={handleSubmit}
          disabled={loading}
        >
          {loading ? "Creating account…" : "Create Account →"}
        </button>

        <p className="auth-switch">
          Already have an account?{" "}
          <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}

export default Signup;