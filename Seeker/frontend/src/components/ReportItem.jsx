import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { authFetch, fileToDataUrl, publicFetch } from "../api";
import "../App.css";

const today      = new Date();
const tenDaysAgo = new Date();
tenDaysAgo.setDate(today.getDate() - 10);

const fmt = (d) => d.toISOString().split("T")[0];

function ReportItem() {
  const navigate = useNavigate();

  const [data, setData] = useState({
    item_name:   "",
    description: "",
    category_id: "",
    location_id: "",
    item_type:   "lost",
    priority:    "medium",
    report_date: fmt(today),
    image_url:   "",
  });

  const [categories, setCategories] = useState([]);
  const [locations,  setLocations]  = useState([]);
  const [loading,    setLoading]    = useState(false);
  const [errors,     setErrors]     = useState({});

  useEffect(() => {
    publicFetch("/items/categories").then(r => r.json()).then(d => {
      if (Array.isArray(d)) setCategories(d);
    }).catch(() => {});

    publicFetch("/items/locations").then(r => r.json()).then(d => {
      if (Array.isArray(d)) setLocations(d);
    }).catch(() => {});
  }, []);

  const validate = () => {
    const err = {};
    if (!data.item_name.trim()) err.item_name   = "Item name is required";
    if (!data.category_id)      err.category_id = "Select a category";
    if (!data.location_id)      err.location_id = "Select a location";
    if (!data.report_date)      err.report_date = "Date is required";
    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const handleChange = (e) =>
    setData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      setData((prev) => ({ ...prev, image_url: "" }));
      return;
    }

    if (!file.type.startsWith("image/")) {
      setErrors((prev) => ({ ...prev, image_url: "Please upload an image file" }));
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, image_url: "Image must be 2MB or smaller" }));
      return;
    }

    const imageUrl = await fileToDataUrl(file);
    setErrors((prev) => ({ ...prev, image_url: "" }));
    setData((prev) => ({ ...prev, image_url: imageUrl }));
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);

    try {
      const res    = await authFetch("/items", { method: "POST", body: JSON.stringify(data) });
      const result = await res.json();

      if (!res.ok) {
        setErrors({ form: result.message || "Submission failed" });
        return;
      }

      alert(result.message);
      navigate("/items");
    } catch {
      setErrors({ form: "Network error. Please try again." });
    } finally {
      setLoading(false);
    }
  };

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
        <div className="form-card">
          <h2>Report an Item</h2>
          <p className="form-subtitle">
            Fill in the details below. All fields marked are required.
          </p>

          {errors.form && (
            <div style={{ marginBottom: 16, padding: "10px 14px", background: "rgba(247,106,106,0.1)", border: "1px solid rgba(247,106,106,0.25)", borderRadius: 8, color: "var(--accent-2)", fontSize: 13 }}>
              {errors.form}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

            <div className="field-wrap">
              <label className="field-label">Item Type</label>
              <div className="role-toggle">
                <button
                  type="button"
                  className={`role-btn ${data.item_type === "lost" ? "active" : ""}`}
                  onClick={() => setData(p => ({ ...p, item_type: "lost" }))}
                >
                  Lost
                </button>
                <button
                  type="button"
                  className={`role-btn ${data.item_type === "found" ? "active" : ""}`}
                  onClick={() => setData(p => ({ ...p, item_type: "found" }))}
                >
                  Found
                </button>
              </div>
            </div>

            <div className="field-wrap">
              <label className="field-label">Item Name *</label>
              <input
                className="field-input"
                name="item_name"
                placeholder="e.g. Blue Backpack, Student ID Card…"
                value={data.item_name}
                onChange={handleChange}
              />
              {errors.item_name && <span className="field-error">{errors.item_name}</span>}
            </div>

            <div className="field-wrap">
              <label className="field-label">Description</label>
              <textarea
                className="field-textarea"
                name="description"
                placeholder="Describe the item in detail (color, brand, contents, identifying marks…)"
                value={data.description}
                onChange={handleChange}
                rows={3}
              />
            </div>

            <div className="field-wrap">
              <label className="field-label">Item Image</label>
              <input
                className="field-input"
                type="file"
                accept="image/*"
                onChange={handleImageChange}
              />
              {errors.image_url && <span className="field-error">{errors.image_url}</span>}
              {data.image_url && (
                <img className="upload-preview" src={data.image_url} alt="Item preview" />
              )}
            </div>

            <div className="form-row">
              <div className="field-wrap">
                <label className="field-label">Category *</label>
                <select
                  className="field-select"
                  name="category_id"
                  value={data.category_id}
                  onChange={handleChange}
                >
                  <option value="">Select…</option>
                  {categories.length > 0
                    ? categories.map(c => (
                        <option key={c.category_id} value={c.category_id}>{c.category_name}</option>
                      ))
                    : <>
                        <option value="1">Electronics</option>
                        <option value="2">Documents</option>
                        <option value="3">Bags</option>
                        <option value="4">Accessories</option>
                        <option value="5">Medical Items</option>
                      </>
                  }
                </select>
                {errors.category_id && <span className="field-error">{errors.category_id}</span>}
              </div>

              <div className="field-wrap">
                <label className="field-label">Location *</label>
                <select
                  className="field-select"
                  name="location_id"
                  value={data.location_id}
                  onChange={handleChange}
                >
                  <option value="">Select…</option>
                  {locations.length > 0
                    ? locations.map(l => (
                        <option key={l.location_id} value={l.location_id}>{l.location_name}</option>
                      ))
                    : <>
                        <option value="1">Library</option>
                        <option value="2">Cafeteria</option>
                        <option value="3">Parking Area</option>
                        <option value="4">Lecture Hall A</option>
                        <option value="5">Main Gate</option>
                      </>
                  }
                </select>
                {errors.location_id && <span className="field-error">{errors.location_id}</span>}
              </div>
            </div>

            <div className="form-row">
              <div className="field-wrap">
                <label className="field-label">Priority</label>
                <select className="field-select" name="priority" value={data.priority} onChange={handleChange}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div className="field-wrap">
                <label className="field-label">Report Date *</label>
                <input
                  className="field-input date-input"
                  type="date"
                  name="report_date"
                  value={data.report_date}
                  min={fmt(tenDaysAgo)}
                  max={fmt(today)}
                  onChange={handleChange}
                />
                {errors.report_date && <span className="field-error">{errors.report_date}</span>}
              </div>
            </div>

          </div>

          <button className="form-submit" onClick={handleSubmit} disabled={loading}>
            {loading ? "Submitting…" : "Submit Report →"}
          </button>
        </div>
      </main>

      <style>{`
        .date-input::-webkit-calendar-picker-indicator {
          filter: invert(1);
          cursor: pointer;
        }
      `}</style>
    </div>
  );
}

export default ReportItem;
