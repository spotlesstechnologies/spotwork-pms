import type { PrismaService } from '../prisma/prisma.service.js';

/** Tables that SpotWork may add to and read, but never change. */
const APPEND_ONLY = ['AuditLog'];

/**
 * The role SpotWork works with. It does not own the tables, so whoever breaks
 * into the API still cannot change the schema, or drop the trigger that
 * protects the audit log. Run by the owner after each migration; harmless when repeated.
 */
export async function grantAppRole(owner: PrismaService, role: string, password: string): Promise<void> {
  const run = async (template: string, ...values: string[]) => {
    // Names and passwords cannot be parameters of these commands, so PostgreSQL itself quotes them.
    const [row] = await owner.$queryRawUnsafe<{ sql: string }[]>(`SELECT format($1, VARIADIC $2::text[]) AS sql`, template, values);
    await owner.$executeRawUnsafe(row!.sql);
  };
  const [me] = await owner.$queryRaw<{ owner: string; database: string }[]>`SELECT current_user::text AS owner, current_database()::text AS database`;
  if (me!.owner === role) throw new Error('The application needs a role of its own, not the owner of the tables.');
  const [known] = await owner.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_roles WHERE rolname = ${role}`;
  if (!known!.n) await run('CREATE ROLE %I LOGIN', role);
  await run('ALTER ROLE %I WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', role, password);
  await run('GRANT CONNECT ON DATABASE %I TO %I', me!.database, role);
  await run('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await run('GRANT USAGE ON SCHEMA public TO %I', role);
  await run('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', role);
  await run('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', role);
  await run('REVOKE INSERT, UPDATE, DELETE ON "_prisma_migrations" FROM %I', role);
  for (const table of APPEND_ONLY) await run('REVOKE UPDATE, DELETE ON %I FROM %I', table, role);
}
