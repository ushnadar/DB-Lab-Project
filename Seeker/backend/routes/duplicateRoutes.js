const express = require("express");
const router = express.Router();
const duplicateController = require("../controllers/duplicateController");
const auth = require("../middleware/authMiddleware");

// Admin only routes for duplicate detection
router.get("/detect", auth, duplicateController.detectDuplicates);
router.get("/all", auth, duplicateController.getDuplicates);
router.post("/mark", auth, duplicateController.markAsDuplicate);
router.delete("/:duplicate_id", auth, duplicateController.deleteDuplicate);
router.post("/auto-detect", auth, duplicateController.autoDetectAndSave);

// Suspicious user routes
router.get("/suspicious-users", auth, duplicateController.getSuspiciousUsers);
router.get("/user-activity/:user_id", auth, duplicateController.getUserActivity);

module.exports = router;