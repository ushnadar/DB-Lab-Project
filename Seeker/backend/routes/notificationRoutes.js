const express = require("express");
const router = express.Router();
const auth = require("../middleware/authMiddleware");
const notificationController = require("../controllers/notificationController");

router.get("/", auth, notificationController.getMyNotifications);
router.patch("/read-all", auth, notificationController.markAllNotificationsRead);
router.patch("/:notification_id/read", auth, notificationController.markNotificationRead);

module.exports = router;
