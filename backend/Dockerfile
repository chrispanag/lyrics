FROM golang:1.27-alpine AS build

WORKDIR /src

COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY . .

RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" \
        -o /out/ ./cmd/api ./cmd/migrate

FROM alpine:3.24

RUN apk add --no-cache ca-certificates tzdata \
    && adduser -D -u 10001 -h /app app

WORKDIR /app
COPY --from=build /out/api /out/migrate /app/

USER app
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["/app/api", "-healthcheck"]

CMD ["/app/api"]
