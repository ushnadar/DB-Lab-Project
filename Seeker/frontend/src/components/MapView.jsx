import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { publicFetch } from "../api";
import "../App.css";

const CAMPUS_CENTER = [31.4815212, 74.3030141];
const CAMPUS_ZOOM   = 17;

const LOCATION_COORDS = {
  "Library":        [31.4822, 74.3023],
  "Cafeteria":      [31.4815, 74.3035],
  "Parking Area":   [31.4808, 74.3027],
  "Lecture Hall A": [31.4819, 74.3040],
  "Main Gate":      [31.4807, 74.3030],
  "Other":          [31.4815, 74.3030],
};

export default function MapView() {
  const navigate     = useNavigate();
  const mapRef       = useRef(null);
  const leafletMap   = useRef(null);
  const markersLayer = useRef(null);
  const heatLayer    = useRef(null);
  const alertCircle  = useRef(null);
  const nearCircle   = useRef(null);

  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch (_) { return null; }
  })();
  const isAdmin = currentUser?.role === "admin";

  const [items,        setItems]        = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [mapReady,     setMapReady]     = useState(false);
  const [filter,       setFilter]       = useState("all");
  const [showHeatmap,  setShowHeatmap]  = useState(false);
  const [nearRadius,   setNearRadius]   = useState(0);
  const [userLocation, setUserLocation] = useState(null);
  const [alertActive,  setAlertActive]  = useState(false);
  const [alertMatches, setAlertMatches] = useState([]);
  const [placingAlert, setPlacingAlert] = useState(false);
  const alertRadius = 100;

  // ── 1. Reliable Leaflet loader ────────────────────────────────────────────
  // Handles: first visit, revisit (already loaded), slow CDN (polling)
  useEffect(() => {
    const tryInit = () => {
      if (window.L && mapRef.current && !leafletMap.current) {
        initMap();
        setMapReady(true);
      }
    };

    if (window.L) {
      // Already loaded from a previous page visit
      tryInit();
      return;
    }

    if (!document.getElementById("leaflet-css")) {
      const link = document.createElement("link");
      link.id = "leaflet-css";
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      document.head.appendChild(link);
    }

    if (!document.getElementById("leaflet-js")) {
      const script = document.createElement("script");
      script.id = "leaflet-js";
      script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      script.onload = tryInit;
      document.head.appendChild(script);
    } else {
      // Script tag exists but window.L not ready yet — poll every 100ms
      const poll = setInterval(() => {
        if (window.L) { clearInterval(poll); tryInit(); }
      }, 100);
      return () => clearInterval(poll);
    }
  }, []);

  // ── 2. Fetch map items from DB via vw_map_items view ─────────────────────
  useEffect(() => {
    publicFetch("/items/map")
      .then((r) => r.json())
      .then((d) => { setItems(Array.isArray(d) ? d : []); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  // ── 3. Initialize Leaflet map ─────────────────────────────────────────────
  const initMap = () => {
    if (leafletMap.current || !mapRef.current || !window.L) return;
    const L   = window.L;
    const map = L.map(mapRef.current).setView(CAMPUS_CENTER, CAMPUS_ZOOM);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://openstreetmap.org">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    // Campus boundary — visual only, never captures clicks
    L.circle(CAMPUS_CENTER, {
      radius: 180,
      color: "rgba(124,106,247,0.4)",
      fillColor: "rgba(124,106,247,0.04)",
      fillOpacity: 1,
      weight: 1.5,
      interactive: false,
    }).addTo(map);

    markersLayer.current = L.layerGroup().addTo(map);
    leafletMap.current   = map;
  };

  // ── 4. Re-render item pins on filter/radius/items change ──────────────────
  useEffect(() => {
    if (!leafletMap.current || !window.L) return;
    const L = window.L;
    markersLayer.current.clearLayers();

    const filtered = items.filter((item) => {
      if (filter === "lost"  && item.item_type !== "lost")  return false;
      if (filter === "found" && item.item_type !== "found") return false;
      if (nearRadius > 0 && userLocation) {
        const d = haversine(userLocation[0], userLocation[1], item.latitude, item.longitude);
        if (d > nearRadius) return false;
      }
      return true;
    });

    filtered.forEach((item) => {
      const lat   = item.latitude  || LOCATION_COORDS[item.location_name]?.[0] || CAMPUS_CENTER[0];
      const lng   = item.longitude || LOCATION_COORDS[item.location_name]?.[1] || CAMPUS_CENTER[1];
      const color = item.item_type === "lost" ? "#f76a6a" : "#6af7a3";

      const icon = L.divIcon({
        html: `<div style="background:${color};border:2px solid #fff;border-radius:50% 50% 50% 0;
          width:28px;height:28px;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,0.4);">
          <span style="transform:rotate(45deg);display:block;text-align:center;line-height:28px;font-size:13px;">
            ${item.item_type === "lost" ? "🔍" : "📦"}
          </span></div>`,
        iconSize: [28, 28], iconAnchor: [14, 28], className: "",
      });

      const dateStr = fmtDate(item.lost_date || item.found_date || item.report_date);
      const imgHtml = item.image_url
        ? `<img src="http://localhost:5000${item.image_url}" style="width:100%;border-radius:6px;margin-top:6px;"/>`
        : "";

      const popup = `
        <div style="min-width:160px;font-family:sans-serif;">
          <div style="display:inline-block;padding:2px 8px;border-radius:12px;
            background:${color};color:#fff;font-size:11px;font-weight:700;margin-bottom:4px;">
            ${item.item_type.toUpperCase()}
          </div>
          <div style="font-weight:700;font-size:14px;margin-bottom:2px;">${item.item_name}</div>
          <div style="font-size:12px;color:#666;">${item.category_name} · ${item.location_name}</div>
          <div style="font-size:12px;color:#888;margin-top:2px;">${dateStr}</div>
          ${item.description ? `<p style="font-size:12px;margin:4px 0 0;">${String(item.description).slice(0,80)}…</p>` : ""}
          ${imgHtml}
        </div>`;

      L.marker([lat, lng], { icon }).addTo(markersLayer.current).bindPopup(popup);
    });
  }, [items, filter, nearRadius, userLocation, mapReady]);

  // ── 5. Heatmap ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!leafletMap.current || !window.L) return;
    const L = window.L;

    if (heatLayer.current) { heatLayer.current.remove(); heatLayer.current = null; }
    if (!showHeatmap) return;

    const counts = {};
    items.filter((i) => i.item_type === "lost").forEach((i) => {
      counts[i.location_name] = (counts[i.location_name] || 0) + 1;
    });

    const maxCount = Math.max(...Object.values(counts), 1);
    const layer    = L.layerGroup();

    Object.entries(counts).forEach(([loc, count]) => {
      const coords = LOCATION_COORDS[loc];
      if (!coords) return;
      const ratio   = count / maxCount;
      const radius  = 20 + ratio * 50;
      const opacity = 0.15 + ratio * 0.4;
      const color   = ratio > 0.66 ? "#ff2200" : ratio > 0.33 ? "#ff8800" : "#ffdd00";

      L.circle(coords, {
        radius, color: "transparent",
        fillColor: color, fillOpacity: opacity, interactive: false,
      }).addTo(layer);

      L.marker(coords, {
        icon: L.divIcon({
          html: `<div style="background:rgba(0,0,0,0.65);color:#fff;border-radius:50%;
            width:24px;height:24px;line-height:24px;text-align:center;font-size:11px;font-weight:700;">
            ${count}</div>`,
          iconSize: [24, 24], iconAnchor: [12, 12], className: "",
        }),
        interactive: false,
      }).addTo(layer).bindTooltip(`${loc}: ${count} lost item${count !== 1 ? "s" : ""}`, { permanent: false });
    });

    layer.addTo(leafletMap.current);
    heatLayer.current = layer;
  }, [showHeatmap, items, mapReady]);

  // ── 6. Near Me ────────────────────────────────────────────────────────────
  const handleNearMe = () => {
    if (!navigator.geolocation) { alert("Geolocation not supported by your browser."); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setUserLocation([latitude, longitude]);
        setNearRadius(500);
        if (leafletMap.current && window.L) {
          if (nearCircle.current) nearCircle.current.remove();
          nearCircle.current = window.L.circle([latitude, longitude], {
            radius: 500, color: "#7c6af7",
            fillColor: "rgba(124,106,247,0.1)", weight: 2,
          }).addTo(leafletMap.current)
            .bindPopup("📍 Your location — showing found items within 500 m").openPopup();
          leafletMap.current.setView([latitude, longitude], 17);
        }
      },
      () => alert("Could not get your location. Please allow location access in your browser settings."),
    );
  };

  const clearNearMe = () => {
    setNearRadius(0); setUserLocation(null);
    if (nearCircle.current) { nearCircle.current.remove(); nearCircle.current = null; }
  };

  // ── 7. Alert Zone (users only) ────────────────────────────────────────────
  const toggleAlertPlacement = () => {
    if (!leafletMap.current) return;
    const map = leafletMap.current;
    if (placingAlert) {
      map.off("click", handleAlertClick);
      map.getContainer().style.cursor = "";
      setPlacingAlert(false);
    } else {
      map.getContainer().style.cursor = "crosshair";
      setPlacingAlert(true);
      map.once("click", handleAlertClick);
    }
  };

  const handleAlertClick = (e) => {
    const { lat, lng } = e.latlng;
    setAlertActive(true);
    setPlacingAlert(false);
    if (leafletMap.current) leafletMap.current.getContainer().style.cursor = "";

    if (alertCircle.current) alertCircle.current.remove();
    alertCircle.current = window.L.circle([lat, lng], {
      radius: alertRadius, color: "#f7a36a",
      fillColor: "rgba(247,163,106,0.15)", weight: 2, dashArray: "6 4",
    }).addTo(leafletMap.current).bindPopup("🔔 Alert Zone active").openPopup();

    const matches = items.filter((item) => {
      if (item.item_type !== "found") return false;
      const iLat = item.latitude  || LOCATION_COORDS[item.location_name]?.[0];
      const iLng = item.longitude || LOCATION_COORDS[item.location_name]?.[1];
      if (!iLat || !iLng) return false;
      return haversine(lat, lng, iLat, iLng) <= alertRadius;
    });
    setAlertMatches(matches);
  };

  const clearAlert = () => {
    if (alertCircle.current) { alertCircle.current.remove(); alertCircle.current = null; }
    if (leafletMap.current) {
      leafletMap.current.getContainer().style.cursor = "";
      leafletMap.current.off("click", handleAlertClick);
    }
    setAlertActive(false); setPlacingAlert(false); setAlertMatches([]);
  };

  // ── Utilities ─────────────────────────────────────────────────────────────
  const haversine = (lat1, lng1, lat2, lng2) => {
    if (!lat2 || !lng2) return Infinity;
    const R = 6371000;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat/2)**2 +
              Math.cos(lat1*Math.PI/180) * Math.cos(lat2*Math.PI/180) * Math.sin(dLng/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  };

  const fmtDate = (v) =>
    v ? new Date(v).toLocaleDateString("en-PK", { day:"numeric", month:"short", year:"numeric" }) : "—";

  const hotspots = Object.entries(
    items.filter((i) => i.item_type === "lost").reduce((acc, i) => {
      acc[i.location_name] = (acc[i.location_name] || 0) + 1;
      return acc;
    }, {})
  ).sort((a, b) => b[1] - a[1]);

  const totalLost  = items.filter((i) => i.item_type === "lost").length;
  const totalFound = items.filter((i) => i.item_type === "found").length;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-brand">Lost & Found — Campus Map</div>
        <div className="topbar-right">
          {isAdmin && (
            <div style={{ display:"flex", gap:14, alignItems:"center", marginRight:14, fontSize:13 }}>
              <span style={{ color:"#f76a6a", fontWeight:600 }}>🔍 {totalLost} Lost</span>
              <span style={{ color:"#6af7a3", fontWeight:600 }}>📦 {totalFound} Found</span>
            </div>
          )}
          <button className="logout-btn" onClick={() => navigate(-1)}>← Back</button>
        </div>
      </header>

      <main className="page-content" style={{ padding:"16px 20px" }}>

        {/* Controls */}
        <div style={{ display:"flex", flexWrap:"wrap", gap:10, marginBottom:14, alignItems:"center" }}>
          <div className="role-toggle" style={{ flexShrink:0 }}>
            {["all","lost","found"].map((f) => (
              <button key={f} type="button"
                className={`role-btn ${filter === f ? "active" : ""}`}
                onClick={() => setFilter(f)}>
                {f === "all" ? "All Items" : f === "lost" ? "🔍 Lost" : "📦 Found"}
              </button>
            ))}
          </div>

          <button className={`table-action-btn ${showHeatmap ? "reject" : "approve"}`}
            onClick={() => setShowHeatmap((p) => !p)}>
            🌡 {showHeatmap ? "Hide Heatmap" : "Show Heatmap"}
          </button>

          <button className="table-action-btn approve" onClick={handleNearMe}>
            📍 Near Me
          </button>
          {nearRadius > 0 && (
            <button className="table-action-btn reject" onClick={clearNearMe}>Clear Radius</button>
          )}

          {/* Alert Zone — users only */}
          {!isAdmin && (
            <>
              <button className={`table-action-btn ${placingAlert ? "reject" : ""}`}
                onClick={toggleAlertPlacement}>
                🔔 {placingAlert ? "Cancel — click the map" : alertActive ? "Move Alert Zone" : "Set Alert Zone"}
              </button>
              {alertActive && (
                <button className="table-action-btn reject" onClick={clearAlert}>Clear Alert</button>
              )}
            </>
          )}

          {/* Refresh — admin only */}
          {isAdmin && (
            <button className="table-action-btn" onClick={() => {
              setLoading(true);
              publicFetch("/items/map").then(r=>r.json())
                .then(d=>{setItems(Array.isArray(d)?d:[]);setLoading(false);})
                .catch(()=>setLoading(false));
            }}>🔄 Refresh</button>
          )}
        </div>

        {/* Placing alert hint */}
        {placingAlert && (
          <div style={{ marginBottom:12, padding:"8px 14px",
            background:"rgba(247,163,106,0.1)", border:"1px solid rgba(247,163,106,0.3)",
            borderRadius:8, fontSize:13 }}>
            ✛ Cursor is now a crosshair — click anywhere on the campus map to drop your alert zone.
            Found items within <strong>{alertRadius} m</strong> of that point will be listed.
          </div>
        )}

        {/* Alert results (users only) */}
        {!isAdmin && alertActive && alertMatches.length > 0 && (
          <div style={{ marginBottom:12, padding:"10px 14px",
            background:"rgba(106,247,163,0.08)", border:"1px solid rgba(106,247,163,0.25)",
            borderRadius:8 }}>
            <strong style={{ fontSize:13 }}>
              🔔 {alertMatches.length} found item{alertMatches.length !== 1 ? "s" : ""} in your alert zone:
            </strong>
            <ul style={{ margin:"6px 0 0 16px", fontSize:12, color:"var(--text-secondary)" }}>
              {alertMatches.map((i) => (
                <li key={i.item_id}>{i.item_name} — {i.location_name} ({fmtDate(i.found_date || i.report_date)})</li>
              ))}
            </ul>
          </div>
        )}

        {!isAdmin && alertActive && alertMatches.length === 0 && (
          <div style={{ marginBottom:12, padding:"8px 14px",
            background:"rgba(247,163,106,0.06)", border:"1px solid rgba(247,163,106,0.2)",
            borderRadius:8, fontSize:13, color:"var(--text-secondary)" }}>
            🔔 Alert zone active — no found items currently in this zone.
          </div>
        )}

        {/* Admin banner */}
        {isAdmin && (
          <div style={{ marginBottom:12, padding:"8px 14px",
            background:"rgba(124,106,247,0.08)", border:"1px solid rgba(124,106,247,0.2)",
            borderRadius:8, fontSize:13, color:"var(--text-secondary)" }}>
            👤 <strong style={{ color:"var(--text-primary)" }}>Admin view</strong> —
            use the heatmap to identify high-risk campus zones and filter by type to review distribution.
          </div>
        )}

        {/* Map */}
        <div style={{ position:"relative" }}>
          {(loading || !mapReady) && (
            <div style={{ position:"absolute", inset:0, zIndex:999,
              display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
              background:"rgba(0,0,0,0.5)", borderRadius:12, gap:10 }}>
              <div className="loading-dots"><span /><span /><span /></div>
              <span style={{ color:"#fff", fontSize:13 }}>
                {!mapReady ? "Loading map…" : "Loading items…"}
              </span>
            </div>
          )}
          <div ref={mapRef} style={{
            height:500, borderRadius:12,
            border:"1px solid rgba(255,255,255,0.08)",
            overflow:"hidden",
          }} />
        </div>

        {/* Legend + Hotspots */}
        <div style={{ display:"flex", gap:16, marginTop:14, flexWrap:"wrap" }}>
          <div style={{ flex:1, minWidth:200, background:"var(--surface)", borderRadius:10, padding:"12px 16px" }}>
            <div style={{ fontSize:13, fontWeight:600, marginBottom:8 }}>Map Legend</div>
            <div style={{ fontSize:12, display:"flex", flexDirection:"column", gap:6 }}>
              <span><span style={{ color:"#f76a6a", fontSize:16 }}>🔍</span> Lost item pin</span>
              <span><span style={{ color:"#6af7a3", fontSize:16 }}>📦</span> Found item pin</span>
              {showHeatmap && <>
                <span>🟡 Low-risk hotspot</span>
                <span>🟠 Medium-risk hotspot</span>
                <span>🔴 High-risk hotspot</span>
              </>}
              {!isAdmin && alertActive && <span>🟠 Your alert zone ({alertRadius} m radius)</span>}
              {nearRadius > 0 && <span>🟣 Your 500 m search radius</span>}
              <span style={{ color:"rgba(124,106,247,0.8)" }}>⬤ FAST NUCES campus boundary</span>
            </div>
          </div>

          {hotspots.length > 0 && (
            <div style={{ flex:2, minWidth:260, background:"var(--surface)", borderRadius:10, padding:"12px 16px" }}>
              <div style={{ fontSize:13, fontWeight:600, marginBottom:8 }}>🌡 Lost Item Hotspots</div>
              <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
                {hotspots.map(([loc, count]) => (
                  <div key={loc} style={{ display:"flex", alignItems:"center", gap:8, fontSize:12 }}>
                    <div style={{ flex:1, height:8, borderRadius:4,
                      background:`linear-gradient(90deg,#ff2200 ${Math.round(count/hotspots[0][1]*100)}%,rgba(255,255,255,0.06) 0)` }} />
                    <span style={{ minWidth:130 }}>{loc} — <strong>{count}</strong></span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <p style={{ fontSize:11, color:"var(--text-secondary)", marginTop:10 }}>
          Map © <a href="https://openstreetmap.org" target="_blank" rel="noreferrer"
            style={{ color:"inherit" }}>OpenStreetMap</a>.
          Pins placed at the reported campus location.
        </p>
      </main>
    </div>
  );
}
