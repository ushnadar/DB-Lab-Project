const express        = require("express");
const router         = express.Router();
const itemController = require("../controllers/itemController");
const auth           = require("../middleware/authMiddleware");
const upload         = require("../middleware/upload");

// ── Public routes ──────────────────────────────────────────────────────────
router.get("/",           itemController.getItems);
router.get("/map",        itemController.getMapItems);       // map pins (public)
router.get("/history",    itemController.getItemHistory);
router.get("/search",     itemController.searchItems);
router.get("/categories", itemController.getCategories);
router.get("/locations",  itemController.getLocations);

// ── Protected (authenticated users) ───────────────────────────────────────
router.post("/",              auth, upload.single("image"), itemController.createItem);
router.get("/my/activity",    auth, itemController.getMyActivity);

// Delete a history item the user owns (returned / resolved / archived / rejected only)
router.delete("/:item_id",    auth, itemController.deleteItem);

// ── Admin only ─────────────────────────────────────────────────────────────
router.patch("/:item_id/status",       auth, itemController.updateItemStatus);
router.get("/users/all",               auth, itemController.getAllUsers);
router.delete("/users/:user_id",       auth, itemController.deleteUser);
router.patch("/users/:user_id/ban",    auth, itemController.banUser);      // ban/unban

module.exports = router;