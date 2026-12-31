FROM node:22-alpine AS builder
WORKDIR /app

COPY tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/bridge/package.json packages/bridge/tsconfig.json ./packages/bridge/

RUN npm install --no-save --no-audit --no-fund --ignore-scripts typescript@5.7.3 @types/node@22.10.2

COPY packages/shared/src ./packages/shared/src
COPY packages/bridge/src ./packages/bridge/src

RUN ./node_modules/.bin/tsc -p packages/shared/tsconfig.json \
  && mkdir -p node_modules/@ollama-live-translate/shared \
  && cp packages/shared/package.json node_modules/@ollama-live-translate/shared/package.json \
  && cp -r packages/shared/dist node_modules/@ollama-live-translate/shared/dist \
  && ./node_modules/.bin/tsc -p packages/bridge/tsconfig.json

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV BRIDGE_HOST=0.0.0.0
ENV BRIDGE_PORT=8787

COPY --from=builder /app/packages/bridge/package.json ./package.json
COPY --from=builder /app/packages/bridge/dist ./dist
COPY --from=builder /app/packages/shared/package.json ./node_modules/@ollama-live-translate/shared/package.json
COPY --from=builder /app/packages/shared/dist ./node_modules/@ollama-live-translate/shared/dist

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
