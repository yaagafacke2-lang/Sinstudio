FROM node:22-slim

# Install ffmpeg so /api/convert-video works inside the container
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN chown node:node /app

# Official node:22-slim image includes non-root user "node" (UID 1000), required by Hugging Face Spaces
USER node

COPY --chown=node:node package.json ./
RUN npm install

COPY --chown=node:node . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=7860

EXPOSE 7860
CMD ["npm", "start"]
