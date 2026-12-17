# Deploy TradeLens on Netlify

## Netlify
1. Commit this project to a GitHub repository and grant Netlify access to that repository.
2. In the intended Netlify team, import the GitHub project. Select a Free plan project and deploy from the branch you want.
3. Netlify reads `netlify.toml`. The build command is `npm run build`, Node.js is set to 24, and the publish directory is `dist/tradelens/browser`. The included rewrite handles dashboard and deep-link refreshes. It also works with the Free plan's default Netlify subdomain.
4. Verify `/`, refresh `/products`, create a temporary local product, and check that it persists after refresh.

For a manual update, open the **existing** site in Netlify, go to **Deploys**, and upload the compiled `dist/tradelens/browser` folder to that site's manual deploy area. Use the ZIP contents if you downloaded the packaged build. The folder contains `index.html` and `_redirects`. Keep the same production URL so existing browser databases remain accessible. Netlify stores the frontend.

The TradeLens GitHub Pages branch contains compiled assets. To build from a repository in Netlify, use a branch with the Angular source and `package.json`, or deploy the compiled folder manually.

## Optional Supabase
1. Create a Free project and apply `0001_workspace.sql` and then `0002_workspace_relationships.sql` from `supabase/migrations/` in its SQL editor or through the Supabase CLI.
2. In Auth URL Configuration, set the public Netlify origin as Site URL and permit the exact `https://YOUR-SITE.netlify.app/settings` redirect. Include `http://localhost:3000/settings` for local testing when needed. For the GitHub Pages project build, allow the project base URL with its trailing slash, such as `https://OWNER.github.io/TradeLens/`.
3. Replace the empty values in `public/cloud.json` with the project HTTPS URL and publishable key, then rebuild and redeploy. The empty template enables local-only mode. Do not use a secret or service-role key.
4. In Settings, request a sign-in link, open it, and choose **Open cloud workspace**. Confirm that a second independent test account cannot access the first account’s records or private storage through normal reads or direct database policy tests.
5. Test migration with a backup and small set of local records first. Choose **Preview local records**, review the matching names and attachment count, then choose **Copy new records**. Matching cloud records stay as they are, and linked records are remapped to the existing matching IDs. Attachments require a separate upload.

## Free-tier limits checked
On December 15, 2026 the official Netlify pricing page listed a hard limit of 300 monthly credits on the Free plan, shared across production deploys, bandwidth, requests, and other metered services. Supabase listed 50,000 monthly active users, 500 MB database size, 5 GB egress, 5 GB cached egress, and 1 GB file storage on Free, with up to two active projects and pausing after one week of inactivity. Check plan terms before deployment. [Netlify pricing](https://www.netlify.com/pricing/) · [Supabase pricing](https://supabase.com/pricing)
