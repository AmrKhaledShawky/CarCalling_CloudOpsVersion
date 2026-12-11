FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; \
    npm ci --omit=dev --legacy-peer-deps

COPY --chown=node:node server.js ./
COPY --chown=node:node src ./src

USER node
EXPOSE 5001
CMD ["node", "server.js"]
