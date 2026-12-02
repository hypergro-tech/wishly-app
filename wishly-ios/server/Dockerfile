# Wishly API (server/main.ts) for Cloud Run. Built from wishly-ios/ by server/deploy.sh.
FROM denoland/deno:2.9.8 AS build
WORKDIR /app
ENV DENO_DIR=/deno-dir
COPY base44/ base44/
COPY server/ server/
RUN deno cache --config server/deno.json server/main.ts

# No shell, no package manager: only Deno and the app.
FROM denoland/deno:distroless-2.9.8
WORKDIR /app
ENV DENO_DIR=/deno-dir
COPY --from=build /deno-dir /deno-dir
COPY --from=build /app /app
EXPOSE 8080
# Only what it needs: the network, its settings, and its own files.
CMD ["run", "--config", "server/deno.json", "--cached-only", "--allow-net", "--allow-env", "--allow-read=/app", "server/main.ts"]
