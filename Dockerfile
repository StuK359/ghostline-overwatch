# Ghostline: Global Overwatch — container image. No npm dependencies: Node plus curl and unzip.
#   docker build -t ghostline .
#   docker run -d --name ghostline -p 8077:8077 --restart unless-stopped ghostline
# or simply: docker compose up -d
FROM node:22-alpine
RUN apk add --no-cache curl unzip
WORKDIR /app
COPY . .
RUN mkdir -p data logs bin/gdelt-cache && chown -R node:node /app
USER node
# Inside a container the server must listen on all interfaces; publish the port with -p to choose who can reach it.
ENV HOST=0.0.0.0 PORT=8077 REFRESH_MINUTES=60 CRASH_HOURS=6
EXPOSE 8077
HEALTHCHECK --interval=5m --timeout=10s --start-period=10m \
  CMD curl -fs http://127.0.0.1:8077/healthz >/dev/null || exit 1
CMD ["node", "server.js"]
