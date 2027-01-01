LA FAMILIA CLAN — Netlify + GitHub + persistent player photos

FILES
- index.html: public page and admin panel
- netlify/functions/api.mjs: authenticated API, member list, photo upload and delivery
- netlify.toml / package.json: Netlify setup
- assets/: logo and gallery images

DEPLOY
1. Push the complete project folder to GitHub.
2. Import the repository in Netlify.
3. Build command: npm install
4. Publish directory: .
5. Add environment variables in Netlify Project configuration -> Environment variables:
   LA_FAMILIA_ADMIN_CODE = your admin code (e.g. onlykristi)
   LA_FAMILIA_SESSION_SECRET = a long random secret (at least 32 characters)
6. Deploy.

PLAYER MANAGEMENT
- Admin login is checked on the server.
- Add a player with optional JPG/PNG/WEBP photo (max 3 MB).
- Change or remove a player's photo from the admin list.
- Delete a player and their stored photo.
- Members and images are stored in the site-wide Netlify Blobs store and persist across deploys.

API
GET /.netlify/functions/api -> public member list
GET /.netlify/functions/api?photo=MEMBER_ID -> public player photo
POST /.netlify/functions/api -> admin login JSON {"action":"login","code":"..."}
PUT /.netlify/functions/api -> add member (multipart form, Bearer token)
PATCH /.netlify/functions/api -> replace/remove photo (multipart form, Bearer token)
DELETE /.netlify/functions/api?id=MEMBER_ID -> delete member and photo (Bearer token)

IMPORTANT: Do not commit the admin code or session secret to GitHub.
