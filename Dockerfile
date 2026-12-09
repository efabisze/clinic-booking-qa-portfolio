# Test runner image: Playwright's official image already has the browsers and OS deps.
# Keep the tag in step with @playwright/test in package.json.
FROM mcr.microsoft.com/playwright:v1.65.2-noble
WORKDIR /tests

# Install dependencies first so this layer is cached between code changes.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json playwright.config.ts ./
COPY src ./src
COPY tests ./tests
# The app is copied too, so the image can also run fully on its own (webServer starts it).
COPY app ./app

ENV CI=true
CMD ["npx", "playwright", "test"]
