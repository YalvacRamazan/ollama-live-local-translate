FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/bridge/package.json packages/bridge/tsconfig.json ./packages/bridge/

RUN npm install --ignore-scripts --workspace=@ollama-live-translate/shared --workspace=@ollama-live-translate/bridge

COPY packages/shared/src ./packages/shared/src
COPY packages/bridge/src ./packages/bridge/src

RUN npm run build -w @ollama-live-translate/shared && npm run build -w @ollama-live-translate/bridge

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
CMD ["node", "dist/index.js"]
