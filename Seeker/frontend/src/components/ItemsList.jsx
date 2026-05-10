import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { publicFetch } from "../api";
import "../App.css";

function ItemsList() {
  const navigate  = useNavigate();
  const [items,    setItems]   = useState([]);
  const [loading,  setLoading] = useState(true);
  const [keyword,  setKeyword] = useState("");
  const [itemType, setItemType]= useState("");
  const [priority, setPriority]= useState("");
  const [location, setLocation]= useState("");
  const [category, setCategory]= useState("");

  const user = (() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (_) { return null; }
  })();

  const loadItems = () => {
    setLoading(true);
    publicFetch("/items")
      .then((r) => r.json())
      .then((data) => { setItems(Array.isArray(data) ? data : []); setLoading(false); })
      .catch(() => setLoading(false));
  };

  useEffect(() => { loadItems(); }, []);

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "—";

  const HISTORY_STATUSES = ["returned", "resolved", "rejected", "archived"];

  const filtered = items
    .filter((item) => {
      const matchesStatus   = !HISTORY_STATUSES.includes(item.status);
      const matchesKeyword  = keyword.trim() === "" ||
        item.item_name?.toLowerCase().includes(keyword.toLowerCase()) ||
        item.description?.toLowerCase().includes(keyword.toLowerCase());
      const matchesType     = itemType   === "" || item.item_type === itemType;
      const matchesPriority = priority   === "" || item.priority  === priority;
      const matchesLocation = location   === "" ||
        item.location_name?.toLowerCase().trim() === location.toLowerCase().trim();
      const matchesCategory = category   === "" ||
        item.category_name?.toLowerCase().trim() === category.toLowerCase().trim();
      return matchesStatus && matchesKeyword && matchesType && matchesPriority && matchesLocation && matchesCategory;
    })
    .sort((a, b) => {
      const order = { high: 0, medium: 1, low: 2 };
      return (order[a.priority] ?? 3) - (order[b.priority] ?? 3);
    });

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found</div>
        <div className="topbar-right">
          <button className="logout-btn" onClick={() => navigate("/dashboard")}>
            ← Dashboard
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>Lost & Found Items</h1>
          <p>Browse active items. Click <strong>Claim</strong> on any found item to submit an ownership claim.</p>
        </div>

        {/* Search & filters */}
        <div className="search-bar">
          <div className="search-input-wrap">
            <input
              className="search-input"
              placeholder="Search by item name or description…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>
          <select className="filter-select" value={itemType}  onChange={(e) => setItemType(e.target.value)}>
            <option value="">All Types</option>
            <option value="lost">Lost</option>
            <option value="found">Found</option>
          </select>
          <select className="filter-select" value={priority}  onChange={(e) => setPriority(e.target.value)}>
            <option value="">All Priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select className="filter-select" value={location}  onChange={(e) => setLocation(e.target.value)}>
            <option value="">All Locations</option>
            <option value="Cafeteria">Cafeteria</option>
            <option value="Lecture Hall A">Lecture Hall A</option>
            <option value="Library">Library</option>
            <option value="Main Gate">Main Gate</option>
            <option value="Parking Area">Parking Area</option>
            <option value="Other">Other</option>
          </select>
          <select className="filter-select" value={category}  onChange={(e) => setCategory(e.target.value)}>
            <option value="">All Categories</option>
            <option value="Accessories">Accessories</option>
            <option value="Bags">Bags</option>
            <option value="Documents">Documents</option>
            <option value="Electronics">Electronics</option>
            <option value="Medical Items">Medical Items</option>
            <option value="Other">Other</option>
          </select>
        </div>

        {loading ? (
          <div className="loading-dots"><span /><span /><span /></div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No items found</h3>
            <p>{keyword || itemType || location || category ? "Try a different keyword or filter." : "No active lost or found items at the moment."}</p>
          </div>
        ) : (
          <>
            <p style={{ marginBottom: 16, color: "var(--text-secondary)", fontSize: 14 }}>
              {filtered.length} item{filtered.length !== 1 ? "s" : ""} found
            </p>
            <div className="items-grid">
              {filtered.map((item) => (
                <div
                  className={`item-card ${item.priority === "high" ? "high-priority" : ""}`}
                  key={item.item_id}
                >
                  {item.image_url && (
                    <img className="item-image" src={item.image_url} alt={item.item_name} />
                  )}
                  <div className="item-card-top">
                    <h3>{item.item_name}</h3>
                    <span className={`type-badge ${item.item_type}`}>{item.item_type}</span>
                  </div>
                  <div className="item-meta">
                    <div className="meta-row">{item.category_name}</div>
                    <div className="meta-row">{item.location_name}</div>
                    <div className="meta-row">
                      📅 Report Date: {formatDate(item.report_date)}
                    </div>
                    {item.item_type === "lost" && item.lost_date && (
                      <div className="meta-row">
                        🔍 Date Lost: {formatDate(item.lost_date)}
                      </div>
                    )}
                    {item.item_type === "found" && item.found_date && (
                      <div className="meta-row">
                        📦 Date Found: {formatDate(item.found_date)}
                      </div>
                    )}
                    {item.reported_by && <div className="meta-row">{item.reported_by}</div>}
                  </div>
                  {item.description && <p className="item-desc">{item.description}</p>}
                  <div className="item-footer">
                    <span className={`status-chip ${item.status}`}>{item.status}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`priority-chip ${item.priority}`}>{item.priority}</span>
                      {/* Claim button — found items that are active, logged-in users only */}
                      {user && item.item_type === "found" &&
                        !["returned", "archived", "rejected"].includes(item.status) && (
                        <button
                          className="btn-claim"
                          onClick={() => navigate("/claim", { state: { item } })}
                        >
                          Claim
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default ItemsList;
