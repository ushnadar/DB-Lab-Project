import { useNavigate } from "react-router-dom";
import "../App.css";

function SplashScreen() {
  const navigate = useNavigate();

  return (
    <div className="splash-container">
      <div className="splash-inner">

        <div className="splash-left">
          <div className="splash-tag">
            <span></span> Secure · Fast · Reliable
          </div>

          <h1>
            Lost & Found<br />
            <span>Made Simple</span>
          </h1>

          <p>
            Report lost items, discover found belongings, and reunite people
            with what matters — all in one place.
          </p>

          <div className="splash-actions">
            <button className="btn-primary" onClick={() => navigate("/login")}>
              Sign In →
            </button>
            <button className="btn-outline" onClick={() => navigate("/signup")}>
              Create Account
            </button>
          </div>

          <div className="splash-stats">
            <div className="stat-item">
              <div className="stat-num">500+</div>
              <div className="stat-label">Items Recovered</div>
            </div>
            <div className="stat-item">
              <div className="stat-num">98%</div>
              <div className="stat-label">Success Rate</div>
            </div>
            <div className="stat-item">
              <div className="stat-num">24h</div>
              <div className="stat-label">Avg. Return Time</div>
            </div>
          </div>
        </div>

        <div className="splash-right">
          <div className="splash-icon-wrap">
            <span className="icon-main">📦</span>
          </div>
        </div>

      </div>
    </div>
  );
}

export default SplashScreen;