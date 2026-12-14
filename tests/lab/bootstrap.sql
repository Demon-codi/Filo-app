-- Only loaded into the new, private database before GoTrue's own migrations.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE authenticator NOINHERIT LOGIN PASSWORD :'rest_password';
GRANT anon, authenticated TO authenticator;
CREATE ROLE auth_admin NOINHERIT LOGIN PASSWORD :'auth_password';
CREATE SCHEMA auth AUTHORIZATION auth_admin;
ALTER ROLE auth_admin SET search_path TO auth;
REVOKE ALL ON SCHEMA auth FROM PUBLIC;
GRANT USAGE ON SCHEMA auth TO anon, authenticated;
