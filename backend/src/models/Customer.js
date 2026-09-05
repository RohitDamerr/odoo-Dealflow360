const mongoose = require("mongoose");

const TIERS = ["bronze", "silver", "gold"];

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    tier: { type: String, enum: TIERS, required: true, default: "bronze" },

    // set once the customer accepts a portal invite (modules/customers) and creates a User
    // with role: "customer_portal" — see AUTH.md §3
    portalUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// portal auth → customer resolution — see ARCHITECTURE.md §4b
customerSchema.index({ portalUserId: 1 }, { unique: true, sparse: true });
// admin customer search
customerSchema.index({ name: "text" });

module.exports = mongoose.model("Customer", customerSchema);
module.exports.TIERS = TIERS;
