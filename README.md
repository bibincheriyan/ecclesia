# ECCLESIA V0.1
Single-page Christian history atlas. The public timeline starts empty. It uses the V1.14 monochrome ribbon renderer, and Supabase Auth, PostgREST and private object storage.

## Hosting
Serve index.html, style.css, atlas.js and app.js together at the site root. Production: https://ecclesia-atlas.pages.dev/ (Cloudflare Pages Direct Upload). GitHub Pages remains an alternate URL. The browser contains only a Supabase publishable key, never a secret/service-role key.
The deployed database already has the initial tables. The incremental migrations schema.sql and media.sql add editorial roles, submissions, branch validation, storage permissions, archives and audit history. Administrator email authorization is configured privately in the database, not this repository.

Configure Supabase Authentication > URL Configuration: Site URL and allowed redirect URL to the actual HTTPS site URL. Keep email confirmation enabled and configure a custom SMTP service before inviting public contributors. Administrators should enable strong account MFA at their account provider. Application-level MFA enforcement is not implemented in this version.

## Editorial behavior
Public users can browse. Registered, verified contributors submit additions or corrections; only administrators can approve, reject, return, archive, restore, associate world events, import and export. Branches have equal sibling widths. Published division date/parent/child count cannot change in-place while branches reference them; archive invalidating divisions is rejected. Historical sources and image credits are editorial requirements. Photos are private until their record is approved; user uploads are limited to 2 MB per image.
JSON exports include published records and archived metadata but do not download binary photos or user/auth information. Keep separate periodic database and storage backups. Imports append at most 500 records; they reject duplicates and invalid branch references, never wipe the existing timeline. XLSX or CSV use the Records template columns shown in the CSV download. Wikipedia import is editor-initiated and requires a human-written summary.

Linked photographs use the linked-media.sql migration. They retain the image URL, source page, caption and credit/license; they consume no object storage. Except for Wikimedia, a visitor explicitly loads a remote photo to protect privacy. The backend never fetches remote URLs; external links can break or change.
