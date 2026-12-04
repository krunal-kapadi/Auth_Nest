FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY src/auth-kit/package.json src/auth-kit/tsconfig.json ./src/auth-kit/
COPY example-app/package.json example-app/tsconfig.json ./example-app/

RUN npm ci

COPY src/auth-kit ./src/auth-kit
COPY example-app ./example-app

RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/src/auth-kit/package.json ./src/auth-kit/
COPY --from=builder /app/example-app/package.json ./example-app/
RUN npm ci --omit=dev

COPY --from=builder /app/src/auth-kit/dist ./src/auth-kit/dist
COPY --from=builder /app/example-app/dist ./example-app/dist

EXPOSE 3000
CMD ["node", "example-app/dist/main.js"]
