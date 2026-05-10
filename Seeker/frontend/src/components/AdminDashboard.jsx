import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch, publicFetch } from "../api";
import "../App.css";

function AdminDashboard() {
  const navigate = useNavigate();
  const [users,         setUsers]         = useState([]);
  const [items,         setItems]         = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [deletingId,    setDeletingId]    = useState(null);

  const admin = (() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (_) { return null; }
  })();

  const loadData = async () => {
    setLoading(true);
    try {
      const [usersRes, itemsRes, notifsRes] = await Promise.all([
        authFetch("/items/users/all"),
        publicFetch("/items"),
        authFetch("/notifications"),
      ]);
      const [usersData, itemsData, notifsData] = await Promise.all([
        usersRes.json(),
        itemsRes.json(),
        notifsRes.json(),
      ]);
      setUsers(Array.isArray(usersData)  ? usersData  : []);
      setItems(Array.isArray(itemsData)  ? itemsData  : []);
      setNotifications(Array.isArray(notifsData) ? notifsData : []);
    } catch (err) {
      console.error("AdminDashboard load error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  const stats = useMemo(() => ({
    totalUsers:   users.filter((u) => u.role === "user").length,
    totalItems:   items.length,
    pendingItems: items.filter((i) => i.status === "pending").length,
    highPriority: items.filter((i) => i.priority === "high").length,
    unreadNotifs: notifications.filter((n) => !n.is_read).length,
  }), [users, items, notifications]);

  const logout = () => {
    localStorage.clear();
    navigate("/login", { replace: true });
  };

  const markAllRead = async () => {
    await authFetch("/notifications/read-all", { method: "PATCH" });
    loadData();
  };

  const deleteNotification = async (id) => {
    setDeletingId(id);
    try {
      const res = await authFetch(`/notifications/${id}`, { method: "DELETE" });
      if (res.ok) setNotifications((prev) => prev.filter((n) => n.notification_id !== id));
    } finally {
      setDeletingId(null);
    }
  };

  const deleteAllNotifications = async () => {
    if (!window.confirm("Delete all notifications?")) return;
    const res = await authFetch("/notifications/delete-all", { method: "DELETE" });
    if (res.ok) setNotifications([]);
  };

  const fmt = (v) =>
    v ? new Date(v).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "-";

  const initials = admin?.name
    ? admin.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)
    : "A";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <div className="user-chip">
            <div className="user-avatar">{initials}</div>
            <span className="user-name">{admin?.name || "Admin"}</span>
            <span className="role-badge admin">admin</span>
          </div>
          <button className="logout-btn" onClick={logout}>↪ Logout</button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>Admin Dashboard</h1>
          <p>Overview of the Lost & Found system. Manage reports, users, and fraud detection from here.</p>
        </div>

        {/* ── Stats ── */}
        <div className="admin-summary-grid" style={{ marginBottom: 24 }}>
          <div className="admin-summary">
            <strong>{stats.totalUsers}</strong>
            <span>Registered Users</span>
          </div>
          <div className="admin-summary">
            <strong>{stats.totalItems}</strong>
            <span>Active Items</span>
          </div>
          <div
            className="admin-summary"
            style={{ cursor: stats.pendingItems > 0 ? "pointer" : "default" }}
            onClick={() => stats.pendingItems > 0 && navigate("/admin/reports")}
          >
            <strong style={{ color: stats.pendingItems > 0 ? "var(--accent-2)" : "inherit" }}>
              {stats.pendingItems}
            </strong>
            <span>Pending Review</span>
          </div>
          <div className="admin-summary">
            <strong style={{ color: stats.highPriority > 0 ? "#f7a36a" : "inherit" }}>
              {stats.highPriority}
            </strong>
            <span>High Priority</span>
          </div>
          <div className="admin-summary">
            <strong style={{ color: stats.unreadNotifs > 0 ? "var(--accent-2)" : "inherit" }}>
              {stats.unreadNotifs}
            </strong>
            <span>Unread Alerts</span>
          </div>
        </div>

        {/* ── Navigation cards ── */}
        <div style={{ display: "flex", gap: 8, marginBottom: 28, flexWrap: "wrap" }}>
          <button
            className="table-action-btn approve"
            onClick={() => navigate("/admin/reports")}
          >
            📋 Manage Reports
          </button>
          <button
            className="table-action-btn approve"
            onClick={() => navigate("/admin/duplicates")}
          >
            🔍 Fraud Detection
          </button>
          <button
            className="table-action-btn"
            onClick={() => navigate("/admin/users")}
          >
            👥 Manage Users
          </button>
          <button
            className="table-action-btn"
            onClick={() => navigate("/map")}
          >
            🗺 Campus Map
          </button>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : (
          <>
            {/* ── Pending items banner ── */}
            {stats.pendingItems > 0 && (
              <div
                onClick={() => navigate("/admin/reports")}
                style={{
                  marginBottom: 24, padding: "14px 18px",
                  background: "rgba(247,163,106,0.1)",
                  border: "1px solid rgba(247,163,106,0.3)",
                  borderRadius: 10, cursor: "pointer",
                  display: "flex", alignItems: "center", gap: 12,
                }}
              >
                <span style={{ fontSize: 22 }}>⏳</span>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {stats.pendingItems} item{stats.pendingItems !== 1 ? "s" : ""} waiting for your review
                  </div>
                  <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
                    Click to go to Manage Reports →
                  </div>
                </div>
              </div>
            )}

            {/* ── Notifications ── */}
            <section className="activity-section" style={{ marginBottom: 32 }}>
              <div className="section-heading">
                <h2>
                  Notifications
                  {stats.unreadNotifs > 0 && (
                    <span style={{
                      marginLeft: 8, background: "var(--accent-2)", color: "#fff",
                      borderRadius: "50%", fontSize: 11, fontWeight: 700, padding: "2px 7px",
                    }}>
                      {stats.unreadNotifs}
                    </span>
                  )}
                </h2>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="table-action-btn approve"
                    onClick={markAllRead}
                    disabled={notifications.length === 0 || notifications.every((n) => n.is_read)}
                  >
                    Mark all read
                  </button>
                  <button
                    className="table-action-btn reject"
                    onClick={deleteAllNotifications}
                    disabled={notifications.length === 0}
                    style={{ opacity: notifications.length === 0 ? 0.5 : 1 }}
                  >
                    Delete all
                  </button>
                </div>
              </div>

              {notifications.length === 0 ? (
                <div className="empty-state"><p>No notifications yet. You'll be alerted when users submit items or claims.</p></div>
              ) : (
                <div className="activity-list">
                  {notifications.slice(0, 15).map((n) => (
                    <div
                      key={n.notification_id}
                      className={`activity-card ${n.is_read ? "read" : "unread"}`}
                      style={{ display: "flex", alignItems: "center", gap: 12 }}
                    >
                      <div style={{ flex: 1 }}>
                        <p style={{ margin: 0 }}>{n.message}</p>
                        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {fmt(n.created_at)}
                        </span>
                      </div>
                      {!n.is_read && <div className="activity-pill">New</div>}
                      <button
                        onClick={() => deleteNotification(n.notification_id)}
                        disabled={deletingId === n.notification_id}
                        title="Delete notification"
                        style={{
                          background: "transparent", border: "none", cursor: "pointer",
                          color: "var(--text-secondary)", fontSize: 16, padding: "4px 6px",
                          borderRadius: 6, flexShrink: 0,
                          opacity: deletingId === n.notification_id ? 0.4 : 1,
                          transition: "color 0.15s",
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.color = "var(--accent-2)")}
                        onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-secondary)")}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  {notifications.length > 15 && (
                    <p style={{ textAlign: "center", fontSize: 13, color: "var(--text-secondary)", marginTop: 8 }}>
                      Showing 15 of {notifications.length} — delete read ones to clear the list
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* ── High priority items ── */}
            {items.filter((i) => i.priority === "high").length > 0 && (
              <section className="admin-section">
                <div className="section-heading">
                  <h2>High Priority Items</h2>
                  <button
                    className="table-action-btn"
                    onClick={() => navigate("/admin/reports")}
                  >
                    View all →
                  </button>
                </div>
                <div className="items-grid">
                  {items.filter((i) => i.priority === "high").slice(0, 3).map((item) => (
                    <div className="item-card high-priority" key={item.item_id}>
                      {item.image_url && (
                        <img className="item-image" src={item.image_url} alt={item.item_name} />
                      )}
                      <div className="item-card-top">
                        <h3>{item.item_name}</h3>
                        <span className={`type-badge ${item.item_type}`}>{item.item_type}</span>
                      </div>
                      {item.description && (
                        <p className="item-desc">
                          {item.description.slice(0, 80)}{item.description.length > 80 ? "…" : ""}
                        </p>
                      )}
                      <div className="item-footer">
                        <span className={`status-chip ${item.status}`}>{item.status}</span>
                        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                          {item.category_name} · {item.location_name}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default AdminDashboard;