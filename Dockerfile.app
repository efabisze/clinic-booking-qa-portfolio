# Demo clinic booking app (system under test). No npm dependencies needed.
FROM node:24-alpine
WORKDIR /app
COPY app ./app
ENV PORT=3000
EXPOSE 3000
USER node
HEALTHCHECK --interval=5s --timeout=3s --retries=10 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1
CMD ["node", "app/server.js"]
