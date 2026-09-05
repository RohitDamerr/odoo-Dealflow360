const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const ROLES = ["admin", "sales_rep", "sales_manager", "finance_ops", "customer_portal"];
const SALT_ROUNDS = 10;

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

    // portal users authenticate via magic link and are tied to exactly one customer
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

// login lookup
userSchema.index({ email: 1 }, { unique: true });

// --- instance methods: behavior that belongs to a single user document ---
userSchema.methods.comparePassword = function (plainPassword) {
  if (!this.passwordHash) return Promise.resolve(false);
  return bcrypt.compare(plainPassword, this.passwordHash);
};

// --- statics: behavior that belongs to the collection as a whole ---
userSchema.statics.findByEmail = function (email) {
  return this.findOne({ email });
};

userSchema.statics.hashPassword = function (plainPassword) {
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
};

userSchema.set("toJSON", {
  transform: (_doc, ret) => {
    delete ret.passwordHash; // never let the hash leak through res.json(user)
    return ret;
  },
});

const User = mongoose.model("User", userSchema);
User.ROLES = ROLES;

module.exports = User;
