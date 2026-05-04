import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch } from "../api";
import "../App.css";

function ActivityCenter() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [activity, setActivity] = useState({ reported: [], claimed: [] });
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    try {
      const [notificationsRes, activityRes] = await Promise.all([
        authFetch("/notifications"),
        authFetch("/items/my/activity"),
      ]);

      const [notificationsData, activityData] = await Promise.all([
        notificationsRes.json(),
        activityRes.json(),
      ]);

      setNotifications(Array.isArray(notificationsData) ? notificationsData : []);
      setActivity({
        reported: Array.isArray(activityData.reported) ? activityData.reported : [],
        claimed: Array.isArray(activityData.claimed) ? activityData.claimed : [],
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 15000);
    return () => clearInterval(timer);
  }, []);

  const markAllRead = async () => {
    await authFetch("/notifications/read-all", { method: "PATCH" });
    loadData();
  };

  const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "-";

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <button className="logout-btn" onClick={() => navigate("/dashboard")}>
            Back
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>My Activity</h1>
          <p>Track your item reports, claims, and recent notifications in real time.</p>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : (
          <>
            <section className="activity-section">
              <div className="section-heading">
                <h2>Notifications</h2>
                <button className="table-action-btn approve" onClick={markAllRead}>
                  Mark all read
                </button>
              </div>

              <div className="activity-list">
                {notifications.length === 0 ? (
                  <div className="empty-state"><h3>No notifications yet</h3></div>
                ) : (
                  notifications.map((notification) => (
                    <div key={notification.notification_id} className={`activity-card ${notification.is_read ? "read" : "unread"}`}>
                      <div>
                        <p>{notification.message}</p>
                        <span>{formatDate(notification.created_at)}</span>
                      </div>
                      {!notification.is_read && <div className="activity-pill">New</div>}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="activity-section">
              <div className="section-heading">
                <h2>Reported Items</h2>
              </div>
              <div className="items-grid">
                {activity.reported.map((item) => (
                  <div className="item-card" key={`reported-${item.item_id}`}>
                    {item.image_url && <img className="item-image" src={item.image_url} alt={item.item_name} />}
                    <div className="item-card-top">
                      <h3>{item.item_name}</h3>
                      <span className={`type-badge ${item.item_type}`}>{item.item_type}</span>
                    </div>
                    <div className="item-footer">
                      <span className={`status-chip ${String(item.tracking_status || "").toLowerCase()}`}>{item.tracking_status}</span>
                      <span className={`priority-chip ${item.priority}`}>{item.priority}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="activity-section">
              <div className="section-heading">
                <h2>Claimed Items</h2>
              </div>
              <div className="items-grid">
                {activity.claimed.map((claim) => (
                  <div className="item-card" key={`claimed-${claim.claim_id}`}>
                    {claim.image_url && <img className="item-image" src={claim.image_url} alt={claim.item_name} />}
                    <div className="item-card-top">
                      <h3>{claim.item_name}</h3>
                      <span className={`type-badge ${claim.item_type}`}>{claim.item_type}</span>
                    </div>
                    <div className="item-footer">
                      <span className={`status-chip ${String(claim.tracking_status || "").toLowerCase()}`}>{claim.tracking_status}</span>
                      <span className={`priority-chip ${claim.priority}`}>{claim.priority}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default ActivityCenter;
