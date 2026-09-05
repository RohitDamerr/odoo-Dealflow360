const mongoose = require("mongoose");

const ROLES = ["admin", "sales_rep", "sales_manager", "finance_ops", "customer_portal"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    role: { type: String, enum: ROLES, required: true },

    // internal users (admin/sales_rep/sales_manager/finance_ops) authenticate with a password
    passwordHash: {
      type: String,
      required: function () {
        return this.role !== "customer_portal";
      },
    },

    // portal users authenticate via magic link (AUTH.md §3) and are tied to exactly one customer
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      required: function () {
        return this.role === "customer_portal";
      },
    },
  },
  { timestamps: true }
);

// login lookup — see ARCHITECTURE.md §4b
userSchema.index({ email: 1 }, { unique: true });

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.passwordHash; // never let the hash leak through res.json(user)
    return ret;
  },
});

module.exports = mongoose.model("User", userSchema);
module.exports.ROLES = ROLES;
