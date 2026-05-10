import React from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";

import SplashScreen    from "./components/SplashScreen";
import Login           from "./components/Login";
import Signup          from "./components/Signup";
import Dashboard       from "./components/Dashboard";
import ReportItem      from "./components/ReportItem";
import ItemsList       from "./components/ItemsList";
import ActivityCenter  from "./components/ActivityCenter";
import AdminUsers      from "./components/AdminUsers";
import AdminReports    from "./components/AdminReports";
import AdminDashboard  from "./components/AdminDashboard";
import AdminDuplicates from "./components/AdminDuplicates";
import ClaimPage       from "./components/ClaimPage";
import MapView         from "./components/MapView";

const PrivateRoute = ({ children }) => {
  const user = localStorage.getItem("user");
  return user ? children : <Navigate to="/login" replace />;
};

const AdminRoute = ({ children }) => {
  const user = JSON.parse(localStorage.getItem("user") || "null");
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "admin") return <Navigate to="/dashboard" replace />;
  return children;
};

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/"       element={<SplashScreen />} />
        <Route path="/login"  element={<Login />} />
        <Route path="/signup" element={<Signup />} />

        <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
        <Route path="/report"    element={<PrivateRoute><ReportItem /></PrivateRoute>} />
        <Route path="/items"     element={<PrivateRoute><ItemsList /></PrivateRoute>} />
        <Route path="/activity"  element={<PrivateRoute><ActivityCenter /></PrivateRoute>} />
        <Route path="/claim"     element={<PrivateRoute><ClaimPage /></PrivateRoute>} />
        <Route path="/map"       element={<PrivateRoute><MapView /></PrivateRoute>} />

        <Route path="/admin"             element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="/admin/users"       element={<AdminRoute><AdminUsers /></AdminRoute>} />
        <Route path="/admin/reports"     element={<AdminRoute><AdminReports /></AdminRoute>} />
        <Route path="/admin/duplicates"  element={<AdminRoute><AdminDuplicates /></AdminRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default App;