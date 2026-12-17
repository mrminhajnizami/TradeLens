# Database and security

## Local persistence
IndexedDB opens database `tradelens` with `entries`, `prefs`, and `files` stores. Records have UUIDs, collection keys, timestamps, and explicit field values. Related records refer to UUIDs. Drafts are keyed by mode and record identity. Theme and sidebar preferences are small localStorage values. Stock movements and related order updates share an IndexedDB transaction. Local attachment bytes and their metadata are also committed together. The app uses browser locks, where supported, to serialize local record mutations and a BroadcastChannel to refresh other open tabs.

The local database belongs to the current browser profile on this device and site origin. Version 1 to 2 adds the files store and preserves existing entries and preferences. Version 2 JSON backups also carry saved preferences and can read previous version 1 exports. The browser controls quota and eviction. Local mode does not automatically synchronize.

## Supabase
Migration `supabase/migrations/0001_workspace.sql` creates an owner-scoped document-style record table with stable UUIDs, collection validation, JSON size and name constraints, timestamps, and an owner/collection index. It also creates a private attachment bucket. Client-side relation validation follows the collection schema. Migration `0002_workspace_relationships.sql` enforces same-owner relationships and prevents deleting referenced entries. Deferred checks support bulk insertion of related records in a single transaction. The schema represents business fields as JSONB, with server-side checks covering relationships and record structure.

The anonymous role has no table rights. Authenticated users have CRUD rights constrained by owner policies. Storage requires an authenticated user whose UUID matches the top-level object folder. The app loads cloud records only after a session exists. Use a publishable key or legacy anon key in frontend configuration. Service-role keys belong outside the app. Cloud writes and authentication require live project credentials for verification.

Multi-user roles, server-side inventory and financial validation, cross-client locking for business transactions, and explicit audit event history are outstanding.
