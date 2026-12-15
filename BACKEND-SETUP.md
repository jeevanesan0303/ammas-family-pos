# Amma Restaurant POS – Supabase compatibility version
1. In your Supabase SQL Editor run backend/sql/02-pos-collections.sql. The supplied original schema is retained for reference; its normalized tables are NOT used by this version. Do not rerun it if already installed.
2. In Authentication > Users create and confirm the admin user with your chosen password. Use the same email in backend/.env.
3. In PowerShell from project root: cd backend; Copy-Item .env.example .env. Edit .env with your project URL and anon/publishable key and server-only service role/secret key. Never expose the key in Vite or commit .env.
4. npm start (Node 22+). In a second terminal at project root: npm install; npm run dev. Open http://localhost:3000 and sign in using the Supabase Auth user.
5. This is an admin-only compatibility bridge. Existing frontend collections are stored as JSONB in Supabase; no SQLite migration, normalized table mapping, concurrent checkout protection, staff authentication, offline sync or production deployment validation is included. Sessions expire within an hour or on server restart. Do not deploy to multiple cashiers without transactional redesign. Existing local data is not imported. Password changes use Supabase Auth; email changes require Supabase dashboard and .env update.

6. If login fails, verify that the user is confirmed in the same Supabase project as both keys. No default password is installed. Use localhost consistently. Stop older backend processes before restarting.
