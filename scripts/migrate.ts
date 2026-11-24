import { Database } from "../server/database.js";
import { loadConfig } from "../server/config.js";
const db = new Database(loadConfig());
try {
  await db.migrate();
  console.log("PostgreSQL migrations are up to date.");
} finally {
  await db.close();
}
