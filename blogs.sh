#!/usr/bin/env bash
# Blog hosting for the Contabo server. Each blogger gets a separate WordPress site.
# Everything lives in /opt/blogs and uses port 8443 only. The radio (AzuraCast) is not touched.
#
#   bash blogs.sh add <short-name> <domain>     e.g.  bash blogs.sh add demo blogs.daffmedia.com
#   bash blogs.sh list
#   bash blogs.sh domain <short-name> <new-domain> [moved-to]
#        moves a site to a new address. "moved-to" is where the site that used to
#        live at the new address has gone, so its old links and phone app keep working.
#        e.g.  bash blogs.sh domain demo daffmedia.com radio.daffmedia.com
#   bash blogs.sh remove <short-name>           (stops the site; files and database are kept)
set -euo pipefail
ROOT=/opt/blogs
NET=blogs_net
[ "$(id -u)" = "0" ] || { echo "Run this as root."; exit 1; }
command -v docker >/dev/null || { echo "Docker is not installed on this server."; exit 1; }

rand() { head -c 96 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | cut -c1-28; }

base() {
  mkdir -p "$ROOT/sites" "$ROOT/caddy/sites" "$ROOT/db"
  docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null
  [ -f "$ROOT/db.env" ] || { echo "MARIADB_ROOT_PASSWORD=$(rand)" > "$ROOT/db.env"; chmod 600 "$ROOT/db.env"; }
  if [ ! -f "$ROOT/caddy/Caddyfile" ]; then
    cat > "$ROOT/caddy/Caddyfile" <<'CADDY'
{
	auto_https disable_redirects
	https_port 8443
}
import /etc/caddy/sites/*.caddy
CADDY
  fi
  [ -f "$ROOT/uploads.ini" ] || printf 'upload_max_filesize = 64M\npost_max_size = 64M\nmemory_limit = 256M\nmax_execution_time = 120\n' > "$ROOT/uploads.ini"
  if ! docker ps -a --format '{{.Names}}' | grep -qx blogs_db; then
    docker run -d --name blogs_db --network "$NET" --restart unless-stopped \
      --env-file "$ROOT/db.env" -v "$ROOT/db:/var/lib/mysql" mariadb:11 >/dev/null
    echo "Starting the database..."
  fi
  docker start blogs_db >/dev/null 2>&1 || true
  # shellcheck disable=SC1091
  . "$ROOT/db.env"
  for _ in $(seq 1 60); do
    docker exec blogs_db mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e 'SELECT 1' >/dev/null 2>&1 && break
    sleep 2
  done
  docker exec blogs_db mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e 'SELECT 1' >/dev/null 2>&1 || { echo "The database did not start. Stopping here."; exit 1; }
  if ! docker ps -a --format '{{.Names}}' | grep -qx blogs_caddy; then
    docker run -d --name blogs_caddy --network "$NET" --restart unless-stopped -p 8443:8443 \
      -v "$ROOT/caddy/Caddyfile:/etc/caddy/Caddyfile" -v "$ROOT/caddy/sites:/etc/caddy/sites" \
      -v "$ROOT/caddy/data:/data" caddy:2 >/dev/null
  fi
  docker start blogs_caddy >/dev/null 2>&1 || true
}

add() {
  local slug="$1" domain="$2"
  [[ "$slug" =~ ^[a-z0-9]{2,20}$ ]] || { echo "Short name: 2 to 20 lowercase letters or digits, no spaces."; exit 1; }
  [[ "$domain" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "That does not look like a domain name."; exit 1; }
  [ ! -e "$ROOT/sites/$slug.env" ] || { echo "A site called '$slug' already exists."; exit 1; }
  base
  local pass; pass="$(rand)"
  docker exec blogs_db mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e \
    "CREATE DATABASE IF NOT EXISTS wp_$slug CHARACTER SET utf8mb4; CREATE USER IF NOT EXISTS 'wp_$slug'@'%' IDENTIFIED BY '$pass'; GRANT ALL ON wp_$slug.* TO 'wp_$slug'@'%'; FLUSH PRIVILEGES;"
  cat > "$ROOT/sites/$slug.env" <<ENV
DOMAIN=$domain
WORDPRESS_DB_HOST=blogs_db
WORDPRESS_DB_NAME=wp_$slug
WORDPRESS_DB_USER=wp_$slug
WORDPRESS_DB_PASSWORD=$pass
ENV
  chmod 600 "$ROOT/sites/$slug.env"
  mkdir -p "$ROOT/sites/$slug"
  docker run -d --name "wp_$slug" --network "$NET" --restart unless-stopped \
    --env-file "$ROOT/sites/$slug.env" \
    -v "$ROOT/sites/$slug:/var/www/html" -v "$ROOT/uploads.ini:/usr/local/etc/php/conf.d/uploads.ini:ro" \
    wordpress:latest >/dev/null
  cat > "$ROOT/caddy/sites/$slug.caddy" <<CADDY
https://$domain:8443 {
	tls internal
	encode gzip
	reverse_proxy wp_$slug:80
}
CADDY
  docker exec blogs_caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || docker restart blogs_caddy >/dev/null
  echo
  echo "Site '$slug' is running for $domain."
  echo "Next: point $domain at this server through Cloudflare (proxied, port 8443), then open https://$domain to finish the WordPress setup."
}

domain() {
  local slug="$1" new="$2" moved="${3:-}"
  [ -f "$ROOT/sites/$slug.env" ] || { echo "There is no site called '$slug'."; exit 1; }
  [[ "$new" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "That does not look like a domain name."; exit 1; }
  [ -z "$moved" ] || [[ "$moved" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || { echo "The moved-to address does not look like a domain name."; exit 1; }
  base
  local old; old="$(grep '^DOMAIN=' "$ROOT/sites/$slug.env" | cut -d= -f2)"
  [ "$old" != "$new" ] || { echo "'$slug' is already at $new."; exit 0; }
  wpcli() { docker run --rm --user 33:33 --volumes-from "wp_$slug" --network "$NET" --env-file "$ROOT/sites/$slug.env" wordpress:cli wp "$@"; }
  echo "Updating addresses inside WordPress..."
  if [ -n "$moved" ]; then
    wpcli search-replace "https://$new" "https://$moved" --all-tables --skip-columns=guid --quiet || echo "Note: could not rewrite links to the old $new site."
  fi
  wpcli search-replace "$old" "$new" --all-tables --skip-columns=guid --quiet || echo "Note: the full link rewrite did not run; setting the main address only."
  local dbname; dbname="$(grep '^WORDPRESS_DB_NAME=' "$ROOT/sites/$slug.env" | cut -d= -f2)"
  docker exec blogs_db mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" "$dbname" -e \
    "UPDATE wp_options SET option_value='https://$new' WHERE option_name IN ('siteurl','home');"
  {
    echo "https://$new:8443, https://www.$new:8443 {"
    echo "	tls internal"
    echo "	encode gzip"
    echo "	@www host www.$new"
    echo "	redir @www https://$new{uri} permanent"
    if [ -n "$moved" ]; then
      echo "	@app query source=app"
      echo "	redir @app https://$moved/"
      echo "	@oldpages path /news /releases /opinion /news.html /releases.html /opinion.html"
      echo "	redir @oldpages https://$moved{uri}"
    fi
    echo "	reverse_proxy wp_$slug:80"
    echo "}"
    echo "https://$old:8443 {"
    echo "	tls internal"
    echo "	redir https://$new{uri} permanent"
    echo "}"
  } > "$ROOT/caddy/sites/$slug.caddy"
  if [ -n "$moved" ]; then
    # Phones that installed the old site as an app keep a background helper for this address. This retires it.
    cat > "$ROOT/sites/$slug/sw.js" <<'SW'
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.map(n => caches.delete(n))))
    .then(() => self.registration.unregister())
    .then(() => self.clients.matchAll({ type: "window" }))
    .then(cs => cs.forEach(c => c.navigate(c.url))));
});
SW
    chown 33:33 "$ROOT/sites/$slug/sw.js" 2>/dev/null || true
  fi
  sed -i "s/^DOMAIN=.*/DOMAIN=$new/" "$ROOT/sites/$slug.env"
  docker exec blogs_caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || docker restart blogs_caddy >/dev/null
  echo
  echo "Site '$slug' now answers at $new (and www.$new). The old address $old forwards to it."
}

case "${1:-}" in
  add)    [ $# -eq 3 ] || { echo "Use: bash blogs.sh add <short-name> <domain>"; exit 1; }; add "$2" "$3" ;;
  domain) [ $# -ge 3 ] && [ $# -le 4 ] || { echo "Use: bash blogs.sh domain <short-name> <new-domain> [moved-to]"; exit 1; }; domain "$2" "$3" "${4:-}" ;;
  list)   for f in "$ROOT"/sites/*.env; do [ -e "$f" ] || { echo "No sites yet."; break; }; s="$(basename "$f" .env)"; echo "$s  $(grep '^DOMAIN=' "$f" | cut -d= -f2)  $(docker inspect -f '{{.State.Status}}' "wp_$s" 2>/dev/null || echo missing)"; done ;;
  remove) [ $# -eq 2 ] || { echo "Use: bash blogs.sh remove <short-name>"; exit 1; }
          docker rm -f "wp_$2" >/dev/null 2>&1 || true; rm -f "$ROOT/caddy/sites/$2.caddy"
          docker exec blogs_caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || true
          echo "Stopped '$2'. Its files and database are kept in $ROOT." ;;
  *)      sed -n 2,12p "$0" ;;
esac
