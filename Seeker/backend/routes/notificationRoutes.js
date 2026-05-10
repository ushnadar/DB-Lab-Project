const express = require("express");
const router  = express.Router();
const auth    = require("../middleware/authMiddleware");
const notificationController = require("../controllers/notificationController");

router.get("/",                               auth, notificationController.getMyNotifications);
router.patch("/read-all",                     auth, notificationController.markAllNotificationsRead);
router.delete("/delete-all",                  auth, notificationController.deleteAllNotifications);
router.patch("/:notification_id/read",        auth, notificationController.markNotificationRead);
router.delete("/:notification_id",            auth, notificationController.deleteNotification);

module.exports = router;