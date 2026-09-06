require("dotenv").config();
const app = require("./app");
const connectDB = require("./config/db");
const billingCronJobs = require("./jobs/billing.cron");

const PORT = process.env.PORT || 5000;

(async () => {
  await connectDB();
  
  // Initialize billing cron jobs
  billingCronJobs.init();
  
  app.listen(PORT, () => console.log(`DealFlow360 API running on port ${PORT}`));
})();
