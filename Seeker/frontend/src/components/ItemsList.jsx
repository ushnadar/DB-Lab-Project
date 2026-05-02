import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import ClaimModal from "./ClaimModal";
import "../App.css";

function ItemsList() {
  const navigate = useNavigate();
  const [items, setItems]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [claimItem, setClaimItem] = useState(null);
  const [keyword, setKeyword]   = useState("");
  const [itemType, setItemType] = useState("");

  const user = JSON.parse(localStorage.getItem("user") || "null");

  useEffect(() => {
    fetch("http://localhost:5000/api/items")
      .then((r) => r.json())
      .then((data) => {
        setItems(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" }) : "—";

  const filtered = items.filter((item) => {
    const matchesKeyword = keyword.trim() === "" ||
      item.item_name?.toLowerCase().includes(keyword.toLowerCase()) ||
      item.description?.toLowerCase().includes(keyword.toLowerCase());
    const matchesType = itemType === "" || item.item_type === itemType;
    return matchesKeyword && matchesType;
  });

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">
          Lost & Found
        </div>
        <div className="topbar-right">
          <button className="logout-btn" onClick={() => navigate("/dashboard")}>
            ← Dashboard
          </button>
        </div>
      </header>

      <main className="page-content">
        <div className="page-header">
          <h1>All Items</h1>
          <p>{filtered.length} item{filtered.length !== 1 ? "s" : ""} found</p>
        </div>

        <div className="search-bar">
          <div className="search-input-wrap">
            <input
              className="search-input"
              placeholder="Search by item name or description…"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>

          <select
            className="filter-select"
            value={itemType}
            onChange={(e) => setItemType(e.target.value)}
          >
            <option value="">All Types</option>
            <option value="lost">Lost</option>
            <option value="found">Found</option>
          </select>
        </div>

        {loading ? (
          <div className="loading-dots">
            <span /><span /><span />
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No items found</h3>
            <p>{keyword || itemType ? "Try a different keyword or filter." : "No items have been reported."}</p>
          </div>
        ) : (
          <div className="items-grid">
            {filtered.map((item) => (
              <div className="item-card" key={item.item_id}>
                <div className="item-card-top">
                  <h3>{item.item_name}</h3>
                  <span className={`type-badge ${item.item_type}`}>
                    {item.item_type}
                  </span>
                </div>

                <div className="item-meta">
                  <div className="meta-row">{item.category_name}</div>
                  <div className="meta-row">{item.location_name}</div>
                  <div className="meta-row">{formatDate(item.report_date)}</div>
                  {item.reported_by && (
                    <div className="meta-row">{item.reported_by}</div>
                  )}
                </div>

                {item.description && (
                  <p className="item-desc">{item.description}</p>
                )}

                <div className="item-footer">
                  <span className={`status-chip ${item.status}`}>
                    {item.status}
                  </span>

                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div
                      className={`priority-dot ${item.priority}`}
                      title={`${item.priority} priority`}
                    />
                    {user && item.item_type === "lost" && (
                      <button
                        className="btn-claim"
                        onClick={() => setClaimItem(item)}
                      >
                        Claim
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {claimItem && (
        <ClaimModal
          item={claimItem}
          onClose={() => setClaimItem(null)}
        />
      )}
    </div>
  );
}

export default ItemsList;
