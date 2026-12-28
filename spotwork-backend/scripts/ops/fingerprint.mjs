/** Says what a database holds, so that a copy can be compared with it: for every table how many rows, and one number made from all of them. */
export async function fingerprint(db) {
  // Dates and numbers must be written the same way on both sides.
  await db.query(`SET LOCAL timezone = 'UTC'; SET LOCAL datestyle = 'ISO'; SET LOCAL extra_float_digits = 1; SET LOCAL bytea_output = 'hex'`);
  const { rows } = await db.query(`SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`);
  const tables = {};
  for (const { name } of rows) {
    // A sum, so the order of the rows does not matter and nothing has to be kept in memory.
    const { rows: [r] } = await db.query(`SELECT count(*)::text AS count, coalesce(sum(('x' || left(md5(t::text), 15))::bit(60)::bigint::numeric), 0)::text AS sum FROM public.${name} t`);
    tables[name] = `${r.count}:${r.sum}`;
  }
  // Without brackets: PostgreSQL leaves out needless ones when it reads a rule back.
  const { rows: [shape] } = await db.query(`SELECT
    (SELECT md5(string_agg(d, E'\\n' ORDER BY d)) FROM (SELECT translate(conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid), '()', '') AS d FROM pg_constraint WHERE connamespace = 'public'::regnamespace) c) AS constraints,
    (SELECT md5(string_agg(d, E'\\n' ORDER BY d)) FROM (SELECT tgenabled::text || ' ' || pg_get_triggerdef(oid) AS d FROM pg_trigger WHERE NOT tgisinternal) t) AS triggers,
    (SELECT md5(string_agg(d, E'\\n' ORDER BY d)) FROM (SELECT pg_get_functiondef(oid) AS d FROM pg_proc WHERE pronamespace = 'public'::regnamespace) f) AS functions,
    (SELECT md5(string_agg(indexdef, E'\\n' ORDER BY indexdef)) FROM pg_indexes WHERE schemaname = 'public') AS indexes`);
  return { tables, ...shape };
}

export function differences(was, is) {
  const names = new Set([...Object.keys(was.tables), ...Object.keys(is.tables)]);
  const found = [...names].filter((n) => was.tables[n] !== is.tables[n]).map((n) => `${n}: was ${was.tables[n] ?? 'not there'}, is ${is.tables[n] ?? 'not there'}`);
  for (const part of ['constraints', 'triggers', 'functions', 'indexes']) if (was[part] !== is[part]) found.push(`The ${part} differ`);
  return found;
}
