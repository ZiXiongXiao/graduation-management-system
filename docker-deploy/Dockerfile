FROM node:20-alpine

WORKDIR /app

# Install dependencies first for better layer caching
COPY package*.json ./
COPY web/package*.json ./web/
RUN npm ci && npm ci --prefix web

# Copy source code and build frontend assets
COPY . .
RUN npm run build:web

EXPOSE 6019

# Start backend in production mode; it will serve web/dist
CMD ["npm", "run", "start"]
