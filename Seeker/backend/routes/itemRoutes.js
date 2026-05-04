const express = require("express");
const router = express.Router();
const itemController = require("../controllers/itemController");
const auth = require("../middleware/authMiddleware");

// Public routes
router.get("/",              itemController.getItems);
router.get("/search",        itemController.searchItems);
router.get("/categories",    itemController.getCategories);
router.get("/locations",     itemController.getLocations);

// Protected authenticated users only
router.post("/", auth, itemController.createItem);
router.get("/my/activity", auth, itemController.getMyActivity);

// Protected admin only
router.patch("/:item_id/status", auth, itemController.updateItemStatus);
router.get("/users/all",         auth, itemController.getAllUsers);

module.exports = router;
