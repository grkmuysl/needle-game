# The Needle — single-service image: Socket.IO game server + built web guest app
# node >= 24: built-in node:sqlite without flags (question pool database)
FROM node:24-alpine

WORKDIR /app

# install workspace dependencies (mobile-host is intentionally outside the workspaces)
COPY package.json package-lock.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY apps/server/package.json apps/server/
COPY apps/web-guest/package.json apps/web-guest/
RUN npm ci --no-audit --no-fund

COPY packages ./packages
COPY apps/server ./apps/server
COPY apps/web-guest ./apps/web-guest

RUN npm run build -w @needle/web-guest

ENV NODE_ENV=production
EXPOSE 3001

CMD ["npm", "run", "start", "-w", "@needle/server"]
