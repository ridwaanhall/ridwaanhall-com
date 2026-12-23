# What is in `/static/`

Three things use this directory, and none of them is a database row any more.

- **`img/ridwaanhall.webp`** is a picture nothing in the application reads:
  every page has a share card of its own (`opengraph-image.tsx` beside it). It
  stays at `https://ridwaanhall.com/static/img/ridwaanhall.webp` because a link
  shared elsewhere may still show it.
- **`svg/icon/`** holds the skill icons as files, and the site does not serve
  them from here. `scripts/migrate-icons-to-storage.mjs` uploaded them to
  Supabase Storage and repointed each skill's `icon_id`, and every
  `media_asset` now has `source: "storage"`. The directory is what that script
  re-seeds from if somebody unlinks an icon, so its path is written into the
  script.
- **The `static` source** is still understood. `media_asset.source` may say
  `static`, which makes the key a path under `public/` served from here
  (`assetUrl` in `lib/storage/media.ts`); nothing uses it today.

No column in the `app` schema holds a `/static/` address: a scan of every text
and `jsonb` column found none. `app/robots.ts`
leaves `/static/` crawlable.
