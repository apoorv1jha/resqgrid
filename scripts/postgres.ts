import { existsSync } from "node:fs";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

export function localPostgres(options: {
  databaseDir: string;
  port: number;
  user: string;
  password: string;
  database: string;
}) {
  const { databaseDir, port, user, password, database } = options;
  const host = "127.0.0.1";
  const postgres = new EmbeddedPostgres({
    databaseDir,
    port,
    user,
    password,
    authMethod: "scram-sha-256",
    autoRehydrateSymlinks: true,
    initdbFlags: ["--encoding=UTF8"],
    postgresFlags: [
      "-c", `listen_addresses=${host}`,
      "-c", "unix_socket_directories=",
    ],
  });
  return {
    url: `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`,
    async start() {
      if (!existsSync(join(databaseDir, "PG_VERSION"))) {
        await postgres.initialise();
      }
      await postgres.start();
      const client = postgres.getPgClient("postgres", host);
      try {
        await client.connect();
        const existing = await client.query(
          "SELECT 1 FROM pg_database WHERE datname = $1",
          [database],
        );
        if (!existing.rowCount) {
          await client.query(
            `CREATE DATABASE ${client.escapeIdentifier(database)}`,
          );
        }
      } catch (error) {
        await postgres.stop();
        throw error;
      } finally {
        await client.end();
      }
    },
    stop: () => postgres.stop(),
  };
}
