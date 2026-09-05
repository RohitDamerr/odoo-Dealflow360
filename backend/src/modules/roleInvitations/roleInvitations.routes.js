const express = require("express");
const AuthGuard = require("../../middleware/auth.middleware");
const RoleInvitationsController = require("./roleInvitations.controller");

const router = express.Router();
const controller = new RoleInvitationsController();

// Deliberately AuthGuard.verify ONLY on all three routes below — no
// PermissionGuard. This is every user's own inbox, including a "pending"
// role account that otherwise has no permission at all (config/permissions.js
// maps nothing to "pending"). The authorization boundary here isn't a role
// list, it's ownership — enforced inside the controller (an invitation must
// belong to req.user.id to be read/accepted/declined).
router.get("/mine", AuthGuard.verify, controller.listMine);
router.patch("/:id/accept", AuthGuard.verify, controller.accept);
router.patch("/:id/decline", AuthGuard.verify, controller.decline);

module.exports = router;
