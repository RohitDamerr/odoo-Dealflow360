// Mirrors backend's CustomerTier enum + the discount-tiers config's default
// ceilings (config/discount-tiers, admin-editable at /discount-tiers) — this
// is a DISPLAY label only (kept in sync by hand, same as constants/roles.js's
// own note), the real enforced ceiling always comes from the live discount
// config, not this file.
export const TIERS = ["bronze", "silver", "gold", "platinum"];

export const TIER_DISCOUNT_PERCENT = {
  bronze: 10,
  silver: 20,
  gold: 30,
  platinum: 40,
};

export const TIER_LABELS = {
  bronze: `Bronze (${TIER_DISCOUNT_PERCENT.bronze}%)`,
  silver: `Silver (${TIER_DISCOUNT_PERCENT.silver}%)`,
  gold: `Gold (${TIER_DISCOUNT_PERCENT.gold}%)`,
  platinum: `Platinum (${TIER_DISCOUNT_PERCENT.platinum}%)`,
};
