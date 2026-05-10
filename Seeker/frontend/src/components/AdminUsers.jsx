import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch } from "../api";
import "../App.css";

function AdminUsers() {
  const navigate = useNavigate();
  const [users,    setUsers]    = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [deleting, setDeleting] = useState(null);
  const [banning,  setBanning]  = useState(null);

  const currentAdmin = (() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (_) { return null; }
  })();

  const loadUsers = () => {
    setLoading(true);
    authFetch("/items/users/all")
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => setUsers(Array.isArray(d) ? d : []))
      .catch((err) => {
        console.error("Load users error:", err);
        alert("Failed to load users. Make sure you are logged in as admin.");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { loadUsers(); }, []);

  const handleDelete = async (user) => {
    if (!window.confirm(
      `Delete user "${user.name}" (${user.email})?\n\n` +
      `This will permanently remove their account and notifications.\n` +
      `Their reported items will be kept in the system for records.`
    )) return;

    setDeleting(user.user_id);
    try {
      const res  = await authFetch(`/items/users/${user.user_id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { alert(data.message || "Failed to delete user."); return; }
      alert(data.message);
      loadUsers();
    } catch {
      alert("Network error while deleting user. Please try again.");
    } finally {
      setDeleting(null);
    }
  };

  const handleBan = async (user) => {
    const action = user.is_banned ? "unban" : "ban";
    if (!window.confirm(
      `${action === "ban" ? "Ban" : "Unban"} user "${user.name}" (${user.email})?\n\n` +
      (action === "ban"
        ? "This user will not be able to log in until unbanned."
        : "This user will be able to log in again.")
    )) return;

    setBanning(user.user_id);
    try {
      const res  = await authFetch(`/items/users/${user.user_id}/ban`, {
        method: "PATCH",
        body: JSON.stringify({ ban: !user.is_banned }),
      });
      const data = await res.json();
      if (!res.ok) { alert(data.message || `Failed to ${action} user.`); return; }
      alert(data.message);
      loadUsers();
    } catch {
      alert(`Network error while trying to ${action} user. Please try again.`);
    } finally {
      setBanning(null);
    }
  };
  const fmt = (d) =>
    d ? new Date(d).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "—";

  const initials = (name) =>
    name ? name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2) : "?";

  const regularUsers = users.filter((u) => u.role === "user");
  const admins       = users.filter((u) => u.role === "admin");

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          {/* ── FIX: was navigate("/dashboard") — admin back should go to /admin ── */}
          <button className="logout-btn" onClick={() => navigate("/admin")}>
            ← Dashboard
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>Manage Users</h1>
          <p>
            {regularUsers.length} regular user{regularUsers.length !== 1 ? "s" : ""} &nbsp;·&nbsp;
            {admins.length} admin{admins.length !== 1 ? "s" : ""}
          </p>
          <p style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 4 }}>
            <strong>Protected</strong> = admin accounts cannot be deleted. &nbsp;
            <strong>—</strong> = your own account (self-deletion not allowed).
          </p>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : users.length === 0 ? (
          <div className="empty-state"><h3>No users found</h3></div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th>Ban</th>
                  <th>Delete</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isSelf         = currentAdmin && user.user_id === currentAdmin.id;
                  const isAdmin        = user.role === "admin";
                  const canDelete      = !isSelf && !isAdmin;
                  const isBeingDeleted = deleting === user.user_id;

                  return (
                    <tr key={user.user_id}>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <div className="user-avatar" style={{ width: 34, height: 34, fontSize: 13, flexShrink: 0 }}>
                            {initials(user.name)}
                          </div>
                          <span style={{ fontWeight: 500 }}>
                            {user.name}
                            {isSelf && (
                              <span style={{ fontSize: 11, color: "var(--text-secondary)", marginLeft: 6 }}>
                                (you)
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td style={{ color: "var(--text-secondary)" }}>{user.email}</td>
                      <td><span className={`role-badge ${user.role}`}>{user.role}</span></td>
                      <td style={{ color: "var(--text-secondary)" }}>{fmt(user.created_at)}</td>
                      <td>
                        {!isSelf && !isAdmin ? (
                          <button
                            className={`table-action-btn ${user.is_banned ? "approve" : "reject"}`}
                            disabled={banning === user.user_id}
                            onClick={() => handleBan(user)}
                            style={{ minWidth: 70 }}
                          >
                            {banning === user.user_id ? "…" : user.is_banned ? "Unban" : "Ban"}
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", fontStyle: "italic" }}>—</span>
                        )}
                      </td>
                      <td>
                        {canDelete ? (
                          <button
                            className="table-action-btn reject"
                            disabled={isBeingDeleted}
                            onClick={() => handleDelete(user)}
                            style={{ minWidth: 80 }}
                          >
                            {isBeingDeleted ? "Deleting…" : "Delete"}
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: "var(--text-secondary)", fontStyle: "italic" }}>
                            {isSelf ? "—" : "Protected"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}

export default AdminUsers;
