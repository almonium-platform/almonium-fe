# Build Angular first with npm run build -- --configuration <staging|production>.
# Compress on the builder's CPU, even when the server image targets ARM64.
FROM --platform=$BUILDPLATFORM alpine:3.25 AS assets
RUN apk add --no-cache brotli gzip
WORKDIR /bundle
COPY dist/almonium-fe/browser/ ./
RUN find . -type f -size +1023c \( -name '*.js' -o -name '*.css' -o -name '*.html' \
        -o -name '*.json' -o -name '*.svg' -o -name '*.webmanifest' -o -name '*.txt' \) \
    -exec sh -ec 'brotli -q 6 "$@"; gzip -9k "$@"' sh {} +

FROM alpine:3.25
RUN apk add --no-cache nginx nginx-mod-http-brotli
COPY nginx-server.conf /etc/nginx/nginx.conf
# Compose mounts the shared SPA routes at this same path.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=assets /bundle/ /usr/share/nginx/html/
RUN nginx -t
EXPOSE 80
STOPSIGNAL SIGQUIT
CMD ["nginx", "-g", "daemon off;"]
