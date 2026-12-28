FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && mkdir -p /run/tracker && chown node:node /run/tracker
COPY admin.mjs edit.mjs accounts.mjs catalog.mjs server.mjs setup.mjs ./
USER node
CMD ["node","server.mjs"]
