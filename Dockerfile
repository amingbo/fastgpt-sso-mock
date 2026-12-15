FROM node:20-alpine

WORKDIR /app

COPY server.mjs ./

RUN addgroup -S app && adduser -S app -G app \
    && chown -R app:app /app

USER app

ENV NODE_ENV=production \
    PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health >/dev/null 2>&1 || exit 1

CMD ["node", "server.mjs"]
