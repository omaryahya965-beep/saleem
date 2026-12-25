-- One line per table of the backup: rows and a checksum of their content, plus what a data dump does not hold (latest
-- migration, scheduled jobs, policies, triggers, functions). Run before and after a restore: the two must be identical.
\set QUIET on
\pset tuples_only on
\pset format unaligned
set timezone = 'UTC';
set datestyle = 'ISO';
create temp table manifest (k text, v text);
do $$
declare t record; r record;
begin
  for t in
    select n.nspname s, c.relname r from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and (n.nspname = 'public' or (n.nspname, c.relname) in (('auth', 'users'), ('auth', 'identities'), ('storage', 'buckets'), ('storage', 'objects')))
  loop
    execute format('select count(*) n, coalesce(md5(string_agg(h, '''' order by h)), ''-'') h from (select md5(x::text) h from %I.%I x) y', t.s, t.r) into r;
    insert into manifest values (format('table %s.%s', t.s, t.r), format('%s rows %s', r.n, r.h));
  end loop;
end $$;
insert into manifest select 'migration', max(version) from supabase_migrations.schema_migrations;
insert into manifest select 'job ' || jobname, schedule || ' ' || active from cron.job;
insert into manifest select 'policies ' || schemaname, count(*)::text from pg_policies where schemaname in ('public', 'storage') group by schemaname;
insert into manifest select 'triggers ' || n.nspname, count(*)::text from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
  where not g.tgisinternal and n.nspname in ('public', 'auth') group by n.nspname;
insert into manifest select 'functions public', count(*)::text from pg_proc where pronamespace = 'public'::regnamespace;
select k || ': ' || v from manifest order by k collate "C";
