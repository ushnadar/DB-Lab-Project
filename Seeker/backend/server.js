const express = require("express");
const cors    = require("cors");

const app = express();

// Middleware 
app.use(cors());
app.use(express.json());

// Routes 
const authRoutes  = require("./routes/auth");
const itemRoutes  = require("./routes/itemRoutes");
const claimRoutes = require("./routes/claimRoutes");

app.use("/api/auth",   authRoutes);
app.use("/api/items",  itemRoutes);
app.use("/api/claims", claimRoutes);

app.use((req, res) => {
  res.status(404).json({ message: `Route ${req.originalUrl} not found` });
});

app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ message: "Internal server error" });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(` Server running on http://localhost:${PORT}`);
});