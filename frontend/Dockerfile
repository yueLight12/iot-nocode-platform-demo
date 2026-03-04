# build stage
FROM node:18-alpine as builder
WORKDIR /app

# copy package and install dependencies
COPY package.json ./
RUN npm install --silent

# copy source and public assets
COPY ./src ./src
COPY ./public ./public

# build the app (uses REACT_APP_API_URL env var if set)
ARG REACT_APP_API_URL
RUN npm run build

# production image using nginx
FROM nginx:alpine as production
COPY --from=builder /app/build /usr/share/nginx/html
# expose default nginx port
EXPOSE 80

# simple command to run nginx in foreground
CMD ["nginx", "-g", "daemon off;"]

# development image (fallback) - inherits from builder
FROM builder as development
CMD ["npm","start"]
