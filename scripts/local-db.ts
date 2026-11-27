import { homedir } from "node:os";
import { join } from "node:path";
import { localPostgres } from "./postgres";

const postgres = localPostgres({
  databaseDir: join(
    process.env.XDG_DATA_HOME ||
      process.env.LOCALAPPDATA ||
      join(homedir(), ".local", "share"),
    "resqgrid",
    "postgres",
  ),
  port: 5432,
  user: "floodops",
  password: "floodops_local",
  database: "floodops",
});

await postgres.start();
console.log(
  `Local PostgreSQL is ready. Data is kept when stopped.\nDATABASE_URL=${postgres.url}`,
);
