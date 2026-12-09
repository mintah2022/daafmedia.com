# radio.daffmedia.com

Listener website for Daff Online Radio FM, an online radio station streaming from Ghana.

- `index.html` is the whole site. Station settings (name, stream addresses, schedule) are in the `STATION` block near the bottom of the file.
- `assets/` holds the logo, icons and photo.
- `CNAME` tells GitHub Pages to serve the site at radio.daffmedia.com.

The page stays in preview mode, with sample songs, until the stream addresses are filled in.

## News and releases

Both pages fill themselves. `scripts/update_content.py` runs every 2 hours (see `.github/workflows/update-content.yml`) and rewrites `content/news.json` and `content/releases.json`.

- `content/sources.json`: the news sites to read (name and RSS feed address).
- `content/artists.json`: the artists to follow (name and YouTube handle, without the @).
- `content/own-stories.json`: stories written by Daff Online Radio FM itself, shown alongside the headlines.
- `content/status.json`: which feeds and channels worked on the last run. Check here when something is missing.
- `content/channels.json`: saved YouTube channel ids. Delete an entry to make the script look a handle up again.

News items are a headline, a short excerpt and a link to the publisher; full articles are never copied.
