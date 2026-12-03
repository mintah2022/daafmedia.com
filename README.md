# daafmedia.com

Listener website for Daaf Media, an online radio station streaming from Ghana.

- `index.html` is the whole site. Station settings (name, stream addresses, schedule) are in the `STATION` block near the bottom of the file.
- `assets/` holds the logo, icons and photo.
- `CNAME` tells GitHub Pages to serve the site at daafmedia.com.

The page stays in preview mode, with sample songs, until the stream addresses are filled in.

## News and releases

- `news.html` and `releases.html` are filled from `content/news.json` and `content/releases.json`.
- A news item has `date` (YYYY-MM-DD), `title`, `summary`, `body` (a list of paragraphs), and optional `image`, `imageAlt`, `sourceName`, `sourceUrl`.
- A release has `date`, `artist`, `title`, and optional `type` (Single, Album, EP), `link`, `cover`.
