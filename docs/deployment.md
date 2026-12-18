# Deploy TradeLens on Netlify

## Netlify
1. Commit this project to a GitHub repository and grant Netlify access to that repository.
2. In the intended Netlify team, import the GitHub project. Select a Free plan project and deploy from the branch you want.
3. Netlify reads `netlify.toml`. The build command is `npm run build`, Node.js is set to 24, and the publish directory is `dist/tradelens/browser`. The included rewrite handles dashboard and deep-link refreshes. It also works with the Free plan's default Netlify subdomain.
4. Verify `/`, refresh `/products`, create a temporary local product, and check that it persists after refresh.

For a manual update, open the **existing** site in Netlify, go to **Deploys**, and upload the compiled `dist/tradelens/browser` folder to that site's manual deploy area. Use the ZIP contents if you downloaded the packaged build. The folder contains `index.html` and `_redirects`. Keep the same production URL so existing browser databases remain accessible. Netlify stores the frontend.

The TradeLens GitHub Pages branch contains compiled assets. To build from a repository in Netlify, use a branch with the Angular source and `package.json`, or deploy the compiled folder manually.

## Supabase Free setup

1. Create a Supabase Free project and apply the three SQL files in `supabase/migrations/` in numbered order. For a project that already has the first two migrations, apply only `0003_workspace_preferences.sql`.
2. In Authentication → URL Configuration, set the existing Netlify origin as the Site URL and add its exact `/login` URL to Redirect URLs. Keep email authentication and email verification enabled. For testing, authorize the exact test origin and its `/login` path too.
3. Copy the HTTPS project URL and publishable key from Supabase Connect into the `url` and `publishableKey` fields in `public/cloud.json`. Keep secret or service-role keys outside the frontend. A blank template leaves the site in local mode.
4. Build and redeploy the existing site. Sign up with a disposable test account, verify the email, sign in, save a test sheet, and confirm that it loads in another browser. Use a second test account to verify record, preference, and attachment isolation. Test password recovery before moving business data.
5. To migrate existing work, open Settings → Preview local records. Download the local JSON backup, review the collection counts, and choose Copy new records. Keep the original local workspace until the cloud copy and its attachments have been reviewed.
6. Before any production deployment, export a JSON backup from the existing Netlify URL. Retain that URL to preserve access to browser storage.

## Free-tier limits checked
On December 15, 2026 the official Netlify pricing page listed a hard limit of 300 monthly credits on the Free plan, shared across production deploys, bandwidth, requests, and other metered services. Supabase listed 50,000 monthly active users, 500 MB database size, 5 GB egress, 5 GB cached egress, and 1 GB file storage on Free, with up to two active projects and pausing after one week of inactivity. Check plan terms before deployment. [Netlify pricing](https://www.netlify.com/pricing/) · [Supabase pricing](https://supabase.com/pricing)
