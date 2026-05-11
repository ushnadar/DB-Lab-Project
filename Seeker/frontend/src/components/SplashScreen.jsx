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
            Seeker<br />
            <span>Lost & Found</span>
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
              <div className="stat-num"></div>
              <div className="stat-label"></div>
            </div>
            <div className="stat-item">
              <div className="stat-num"></div>
              <div className="stat-label"></div>
            </div>
            <div className="stat-item">
              <div className="stat-num"></div>
              <div className="stat-label"></div>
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