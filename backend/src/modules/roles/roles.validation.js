const Joi = require("joi");
const { CUSTOM_ROLE_ELIGIBLE_KEYS } = require("../../config/permissions");

// Internal key, not a display label — lowercase/digits/underscore only,
// matches the style of the 5 real Role enum values (sales_rep, etc.) so a
// custom role's `name` never looks out of place next to them anywhere it's
// echoed back (JWT `role` field is NOT this — custom roles always carry
// role: "custom_role" in the JWT, this `name` is only ever a CustomRole
// row's own identifier).
const nameSchema = Joi.string().pattern(/^[a-z][a-z0-9_]{1,39}$/).messages({
  "string.pattern.base": "name must be lowercase letters/digits/underscores, starting with a letter (2-40 chars)",
});

const createRoleSchema = Joi.object({
  name: nameSchema.required(),
  label: Joi.string().min(1).max(80).required(),
  permissions: Joi.array().items(Joi.string().valid(...CUSTOM_ROLE_ELIGIBLE_KEYS)).min(0).required(),
});

// `name` deliberately NOT editable — it's the stable identifier; renaming a
// role's display label is fine (`label`), renaming its actual key would be
// a different, riskier operation (nothing currently depends on it besides
// User.customRoleId's FK, which is by id not name, so it'd be safe today,
// but there's no real need for it either — keep the surface small).
const updateRoleSchema = Joi.object({
  label: Joi.string().min(1).max(80).optional(),
  permissions: Joi.array().items(Joi.string().valid(...CUSTOM_ROLE_ELIGIBLE_KEYS)).optional(),
}).min(1);

module.exports = { createRoleSchema, updateRoleSchema };
