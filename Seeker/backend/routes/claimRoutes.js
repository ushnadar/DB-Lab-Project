const express = require("express");
const router = express.Router();
const claimController = require("../controllers/claimController");
const auth = require("../middleware/authMiddleware");

// Submit a claim
router.post("/", auth, claimController.createClaim);

// Admin can view all claims
router.get("/", auth, claimController.getAllClaims);

// Admin can  approve or reject a claim
router.patch("/:claim_id/status", auth, claimController.updateClaimStatus);


// User: withdraw a pending claim or remove a rejected claim from their activity
router.delete("/:claim_id", auth, claimController.deleteClaim);

module.exports = router;