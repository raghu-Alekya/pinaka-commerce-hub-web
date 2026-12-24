# Stage 1: Build React/Vite application
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./

RUN npm ci

COPY . .

ARG VITE_APP_ENV=production
ARG VITE_API_BASE_URL=/connector/api/v1
ARG VITE_API_ROUTING_MODE=

ENV VITE_APP_ENV=${VITE_APP_ENV}
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_API_ROUTING_MODE=${VITE_API_ROUTING_MODE}

RUN npm run build


# Stage 2: Serve using Nginx
FROM nginx:stable-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
