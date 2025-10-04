package main

import (
	"context"
	"github.com/heroiclabs/nakama-common/runtime"
)

func InitModule(ctx context.Context, logger runtime.Logger, nk runtime.NakamaModule, initializer runtime.Initializer) error {
    logger.Debug("Basic Go plugin loaded.")
	logger.Info("Plugin loading - Info level")
    logger.Debug("Plugin loading - Debug level")
    logger.Warn("Plugin loading - Warn level")
    return nil
}