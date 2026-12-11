# Multi-stage production Dockerfile for Google Cloud Run
FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src/server ./src/server
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

RUN addgroup -S akz && adduser -S akz -G akz
USER akz

EXPOSE 3000
CMD ["npx", "tsx", "server.ts"]
