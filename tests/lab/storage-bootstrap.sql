-- For the isolated container only. Storage runs its own schema migrations.
CREATE ROLE supabase_storage_admin NOINHERIT LOGIN PASSWORD :'storage_password';
GRANT anon, authenticated, service_role TO supabase_storage_admin;
CREATE SCHEMA storage AUTHORIZATION supabase_storage_admin;
ALTER ROLE supabase_storage_admin SET search_path TO storage, public;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA auth TO supabase_storage_admin;
