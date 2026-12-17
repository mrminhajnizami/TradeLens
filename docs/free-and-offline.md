# Use TradeLens for free

Local mode needs no account, hosted database, API subscription, or payment method. App data and uploaded attachments are stored in the browser profile. Keep using the same browser profile and URL, and export a JSON backup from Settings before switching devices or changing the URL.

The standalone release includes the compiled app and a small server that listens only on your computer. Install the free Node.js 24 LTS release, extract the archive, and run `node start-tradelens.mjs` from the extracted folder. Open `http://localhost:3000`. There is no dependency installation or build step for the standalone package. Start the same server again when you want to use TradeLens. The local server does not need Internet access.

For the hosted static app, give the first load time to finish caching the application. After the production service worker finishes its initial cache, local entry, navigation, reloads, and browser-held records remain available without connectivity. Cloud sign-in, synchronization, and remote images require connectivity. Clear browser storage only after exporting your backup.

Netlify and Supabase are optional services. Use only their Free plans and stay within their published allowances. A hosted project is subject to its provider's quotas, inactivity rules, and availability. The standalone package remains available if hosting pauses or the account is never connected.
