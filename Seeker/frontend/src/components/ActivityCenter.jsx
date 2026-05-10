import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch } from "../api";
import "../App.css";

const getCurrentUser = () => {
  const allKeys = Object.keys(localStorage);
  const userKey = allKeys.find((k) => k.startsWith("user_") && !k.startsWith("user_undefined"));
  if (userKey) { try { return JSON.parse(localStorage.getItem(userKey)); } catch (_) {} }
  try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (_) { return null; }
};

// Statuses where a reported item can be deleted by the user
const DELETABLE_ITEM_STATUSES   = ["returned","resolved","archived","rejected"];
// Statuses where a claim can be deleted/withdrawn by the user
const DELETABLE_CLAIM_STATUSES  = ["pending","rejected","approved"]; // pending=withdraw, rejected/approved=cleanup

function ActivityCenter() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [activity,      setActivity]      = useState({ reported: [], claimed: [] });
  const [loading,       setLoading]       = useState(true);
  const [deletingNotif, setDeletingNotif] = useState(null);
  const [deletingItem,  setDeletingItem]  = useState(null);
  const [deletingClaim, setDeletingClaim] = useState(null);

  const currentUser = getCurrentUser();

  const loadData = async () => {
    try {
      const [nRes, aRes] = await Promise.all([
        authFetch("/notifications"),
        authFetch("/items/my/activity"),
      ]);
      const [nData, aData] = await Promise.all([nRes.json(), aRes.json()]);
      setNotifications(Array.isArray(nData) ? nData : []);
      setActivity({
        reported: Array.isArray(aData.reported) ? aData.reported : [],
        claimed:  Array.isArray(aData.claimed)  ? aData.claimed  : [],
      });
    } catch (err) {
      console.error("Load data error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 15000);
    return () => clearInterval(timer);
  }, []);

  // ── Notifications ──────────────────────────────────────────────────────────
  const markAllRead = async () => {
    await authFetch("/notifications/read-all", { method: "PATCH" });
    loadData();
  };

  const deleteNotification = async (id) => {
    setDeletingNotif(id);
    try {
      const res = await authFetch(`/notifications/${id}`, { method: "DELETE" });
      if (res.ok) setNotifications((prev) => prev.filter((n) => n.notification_id !== id));
    } finally { setDeletingNotif(null); }
  };

  const deleteAllNotifications = async () => {
    if (!window.confirm("Delete all notifications? This cannot be undone.")) return;
    const res = await authFetch("/notifications/delete-all", { method: "DELETE" });
    if (res.ok) setNotifications([]);
  };

  // ── Delete a reported item ─────────────────────────────────────────────────
  // Only terminal-status items can be deleted (returned/resolved/archived/rejected).
  // Active/pending items cannot be deleted — they must be managed by admin.
  const deleteReportedItem = async (item) => {
    const action = item.status === "pending" || item.status === "approved"
      ? "This item is still active — only returned, resolved, archived, or rejected items can be deleted from your activity."
      : null;
    if (action) { alert(action); return; }

    if (!window.confirm(`Delete your report for "${item.item_name}"?\n\nThis is permanent and will remove any associated claims.`)) return;

    setDeletingItem(item.item_id);
    try {
      const res  = await authFetch(`/items/${item.item_id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { alert(data.message || "Failed to delete item."); return; }
      setActivity((prev) => ({ ...prev, reported: prev.reported.filter((i) => i.item_id !== item.item_id) }));
    } catch { alert("Network error. Please try again."); }
    finally { setDeletingItem(null); }
  };

  // ── Delete / withdraw a claim ──────────────────────────────────────────────
  // Pending → "Withdraw" (removes the claim, reverts item if no other claims)
  // Rejected → "Remove" (cleanup from activity view)
  // Approved/Verified → cannot be deleted
  const deleteClaim = async (claim) => {
    if (!DELETABLE_CLAIM_STATUSES.includes(claim.claim_status)) {
      alert(`Cannot delete a claim with status '${claim.claim_status}'. Only pending or rejected claims can be removed.`);
      return;
    }

    const label  = claim.claim_status === "pending" ? "Withdraw" : "Remove";
    const detail = claim.claim_status === "pending"
      ? `Withdraw your claim for "${claim.item_name}"?\n\nThis will cancel your claim. The item will be made available for others to claim if no other claims are pending.`
      : `Remove this claim for "${claim.item_name}" from your activity?`;

    if (!window.confirm(detail)) return;

    setDeletingClaim(claim.claim_id);
    try {
      const res  = await authFetch(`/claims/${claim.claim_id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) { alert(data.message || "Failed to delete claim."); return; }
      setActivity((prev) => ({ ...prev, claimed: prev.claimed.filter((c) => c.claim_id !== claim.claim_id) }));
    } catch { alert("Network error. Please try again."); }
    finally { setDeletingClaim(null); }
  };

  const formatDate = (v) =>
    v ? new Date(v).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "-";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <button
            className="logout-btn"
            onClick={() => navigate(currentUser?.role === "admin" ? "/admin" : "/dashboard")}
          >
            ← Back
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>My Activity</h1>
          <p>Track your item reports, claims, and notifications{currentUser ? ` for ${currentUser.name}` : ""}.</p>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : (
          <>
            {/* ── NOTIFICATIONS ── */}
            <section className="activity-section">
              <div className="section-heading">
                <h2>
                  Notifications
                  {notifications.filter((n) => !n.is_read).length > 0 && (
                    <span style={{
                      marginLeft: 8, background: "var(--accent-2)", color: "#fff",
                      borderRadius: "50%", fontSize: 11, fontWeight: 700, padding: "2px 7px",
                    }}>
                      {notifications.filter((n) => !n.is_read).length}
                    </span>
                  )}
                </h2>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="table-action-btn approve" onClick={markAllRead}
                    disabled={notifications.every((n) => n.is_read)}>
                    Mark all read
                  </button>
                  <button className="table-action-btn reject" onClick={deleteAllNotifications}
                    disabled={notifications.length === 0} style={{ opacity: notifications.length === 0 ? 0.5 : 1 }}>
                    Delete all
                  </button>
                </div>
              </div>

              <div className="activity-list">
                {notifications.length === 0 ? (
                  <div className="empty-state"><h3>No notifications yet</h3></div>
                ) : notifications.map((n) => (
                  <div key={n.notification_id}
                    className={`activity-card ${n.is_read ? "read" : "unread"}`}
                    style={{ display: "flex", alignItems: "center", gap: 12 }}
                  >
                    <div style={{ flex: 1 }}>
                      <p style={{ margin: 0 }}>{n.message}</p>
                      <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{formatDate(n.created_at)}</span>
                    </div>
                    {!n.is_read && <div className="activity-pill">New</div>}
                    <button
                      onClick={() => deleteNotification(n.notification_id)}
                      disabled={deletingNotif === n.notification_id}
                      title="Delete notification"
                      style={{
                        background: "transparent", border: "none", cursor: "pointer",
                        color: "var(--text-secondary)", fontSize: 16, padding: "4px 6px",
                        borderRadius: 6, flexShrink: 0,
                        opacity: deletingNotif === n.notification_id ? 0.4 : 1, transition: "color 0.15s",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = "var(--accent-2)")}
                      onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-secondary)")}
                    >✕</button>
                  </div>
                ))}
              </div>
            </section>

            {/* ── REPORTED ITEMS ── */}
            <section className="activity-section">
              <div className="section-heading">
                <h2>Reported Items</h2>
              </div>
              <p style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 12 }}>
                You can delete items that are in a terminal state (returned, resolved, archived, or rejected).
              </p>
              {activity.reported.length === 0 ? (
                <div className="empty-state"><p>You haven't reported any items yet.</p></div>
              ) : (
                <div className="items-grid">
                  {activity.reported.map((item) => {
                    const canDelete = DELETABLE_ITEM_STATUSES.includes(item.status);
                    return (
                      <div className="item-card" key={`reported-${item.item_id}`}>
                        {item.image_url && <img className="item-image" src={item.image_url} alt={item.item_name} />}
                        <div className="item-card-top">
                          <h3>{item.item_name}</h3>
                          <span className={`type-badge ${item.item_type}`}>{item.item_type}</span>
                        </div>
                        <div className="item-footer">
                          <span className={`status-chip ${String(item.tracking_status || "").toLowerCase().replace(/\s+/g,"-")}`}>
                            {item.tracking_status}
                          </span>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <span className={`priority-chip ${item.priority}`}>{item.priority}</span>
                            {canDelete && (
                              <button
                                className="table-action-btn reject"
                                style={{ fontSize: 11, padding: "3px 8px" }}
                                disabled={deletingItem === item.item_id}
                                onClick={() => deleteReportedItem(item)}
                              >
                                {deletingItem === item.item_id ? "…" : "Delete"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ── CLAIMED ITEMS ── */}
            <section className="activity-section">
              <div className="section-heading">
                <h2>Claimed Items</h2>
              </div>
              <p style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 12 }}>
                <strong>Withdraw</strong> removes a pending claim before admin reviews it. <strong>Remove</strong> clears rejected claims from your view.
              </p>
              {activity.claimed.length === 0 ? (
                <div className="empty-state"><p>You haven't submitted any claims yet.</p></div>
              ) : (
                <div className="items-grid">
                  {activity.claimed.map((claim) => {
                    const canWithdraw = claim.claim_status === "pending";
                    const canRemove   = claim.claim_status === "rejected" || claim.claim_status === "approved";
                    const btnLabel    = canWithdraw ? "Withdraw" : canRemove ? "Remove" : null;
                    return (
                      <div className="item-card" key={`claimed-${claim.claim_id}`}>
                        {claim.image_url && <img className="item-image" src={claim.image_url} alt={claim.item_name} />}
                        <div className="item-card-top">
                          <h3>{claim.item_name}</h3>
                          <span className={`type-badge ${claim.item_type}`}>{claim.item_type}</span>
                        </div>
                        <div className="item-footer">
                          <span className={`status-chip ${String(claim.tracking_status || "").toLowerCase().replace(/\s+/g,"-")}`}>
                            {claim.tracking_status}
                          </span>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <span className={`priority-chip ${claim.priority}`}>{claim.priority}</span>
                            {btnLabel && (
                              <button
                                className="table-action-btn reject"
                                style={{ fontSize: 11, padding: "3px 8px" }}
                                disabled={deletingClaim === claim.claim_id}
                                onClick={() => deleteClaim(claim)}
                              >
                                {deletingClaim === claim.claim_id ? "…" : btnLabel}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default ActivityCenter;
