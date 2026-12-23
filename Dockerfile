# The game is plain files: no build, only a web server in front of them.
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY index.html style.css manifest.webmanifest robots.txt sitemap.xml /srv/
COPY assets /srv/assets
COPY src /srv/src
