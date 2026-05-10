import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { publicFetch } from "../api";
import "../App.css";

const today        = new Date();
const oneMonthAgo  = new Date();
oneMonthAgo.setDate(today.getDate() - 30);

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
    lost_date:   "",
    found_date:  "",
  });

  const [imageFile,    setImageFile]    = useState(null);
  const [imagePreview, setImagePreview] = useState("");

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
    if (data.item_type === "lost"  && !data.lost_date)  err.lost_date  = "Date lost is required";
    if (data.item_type === "found" && !data.found_date) err.found_date = "Date found is required";

    if (data.item_type === "lost" && data.lost_date && data.report_date) {
      if (data.report_date < data.lost_date)
        err.report_date = "Report date cannot be before the date lost";
    }
    if (data.item_type === "found" && data.found_date && data.report_date) {
      if (data.report_date < data.found_date)
        err.report_date = "Report date cannot be before the date found";
    }
    if (data.item_type === "found" && data.found_date) {
      // Warn the user upfront: the server will reject found_date < any matching lost_date.
      // We don't know other users' lost dates here, so we surface the server error clearly below.
      // But we can catch the obvious self-contradiction: found_date in the future.
      if (data.found_date > fmt(today))
        err.found_date = "Found date cannot be in the future";
    }

    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const handleChange = (e) =>
    setData((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];

    if (!file) {
      setImageFile(null);
      setImagePreview("");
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

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setErrors((prev) => ({ ...prev, image_url: "" }));
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    setLoading(true);

    try {
      // Build FormData instead of JSON
      const formData = new FormData();
      formData.append("item_name",   data.item_name);
      formData.append("description", data.description);
      formData.append("category_id", data.category_id);
      formData.append("location_id", data.location_id);
      formData.append("item_type",   data.item_type);
      formData.append("priority",    data.priority);
      formData.append("report_date", data.report_date);
      if (data.item_type === "lost") {
        formData.append("lost_date",  data.lost_date);
      }
      if (data.item_type === "found") {
        formData.append("found_date", data.found_date);
      }

      // Attach the actual file (field name must match upload.single("image") in the route)
      if (imageFile) {
        formData.append("image", imageFile);
      }

      const token = localStorage.getItem("token");

      const res = await fetch("http://localhost:5000/api/items", {
        method:  "POST",
        headers: {
          // Do NOT set Content-Type here — the browser sets it automatically
          // (with the correct multipart boundary) when the body is FormData
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const result = await res.json();

      if (!res.ok) {
        const errMsg = result.message || "Submission failed";
        // Date conflict errors are longer and actionable — highlight them distinctly
        const isDateConflict = errMsg.toLowerCase().includes("date conflict");
        setErrors({ form: errMsg, formType: isDateConflict ? "date_conflict" : "error" });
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
            <div style={{
              marginBottom: 16,
              padding: "10px 14px",
              background: errors.formType === "date_conflict" ? "rgba(255,180,0,0.1)" : "rgba(247,106,106,0.1)",
              border: `1px solid ${errors.formType === "date_conflict" ? "rgba(255,180,0,0.4)" : "rgba(247,106,106,0.25)"}`,
              borderRadius: 8,
              color: errors.formType === "date_conflict" ? "var(--accent-warning, #b8860b)" : "var(--accent-2)",
              fontSize: 13,
              lineHeight: 1.5,
            }}>
              {errors.formType === "date_conflict" && <strong>⚠️ Date Conflict — </strong>}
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
              {/* Preview now uses imagePreview (object URL), not data.image_url */}
              {imagePreview && (
                <img className="upload-preview" src={imagePreview} alt="Item preview" />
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
                        <option value="6">Other</option>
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
                        <option value="6">Other</option>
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
                  min={fmt(oneMonthAgo)}
                  max={fmt(today)}
                  onChange={handleChange}
                />
                {errors.report_date && <span className="field-error">{errors.report_date}</span>}
              </div>
            </div>

            {data.item_type === "lost" && (
              <div className="field-wrap">
                <label className="field-label">Date Lost *</label>
                <input
                  className="field-input date-input"
                  type="date"
                  name="lost_date"
                  value={data.lost_date}
                  min={fmt(oneMonthAgo)}
                  max={fmt(today)}
                  onChange={handleChange}
                />
                {errors.lost_date && <span className="field-error">{errors.lost_date}</span>}
              </div>
            )}

            {data.item_type === "found" && (
              <div className="field-wrap">
                <label className="field-label">Date Found *</label>
                <input
                  className="field-input date-input"
                  type="date"
                  name="found_date"
                  value={data.found_date}
                  min={fmt(oneMonthAgo)}
                  max={fmt(today)}
                  onChange={handleChange}
                />
                {errors.found_date && <span className="field-error">{errors.found_date}</span>}
              </div>
            )}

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