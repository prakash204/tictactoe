# Stage 1: Build Go plugin
FROM golang:1.25 AS builder
WORKDIR /app

# Copy plugin source
COPY ./modules .

# Build Nakama plugin as .so
RUN CGO_ENABLED=1 go build -buildmode=plugin -o tictactoe_plugin.so tictactoe_plugin.go

# Stage 2: Run Nakama
FROM heroiclabs/nakama:3.32.0

# Copy plugin into Nakama's module folder
COPY --from=builder /app/tictactoe_plugin.so /nakama/data/modules/
