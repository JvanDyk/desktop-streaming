'use strict';
require('dotenv').config();

const config = {
  port:         parseInt(process.env.PORT, 10) || 3000,
  // Plain-text password — set this in .env
  password:     process.env.PASSWORD,
  corsOrigin:   process.env.CORS_ORIGIN        || 'http://localhost:5000',

  captureWidth:  parseInt(process.env.CAPTURE_WIDTH,  10) || 1920,
  captureHeight: parseInt(process.env.CAPTURE_HEIGHT, 10) || 1080,
  captureFps:    parseInt(process.env.CAPTURE_FPS,    10) || 30,
  jpegQuality:   parseInt(process.env.JPEG_QUALITY,   10) || 5,

  // Platform-specific capture options
  avfoundationIndex: process.env.AVFOUNDATION_INDEX         || '1',
  xDisplay:          process.env.DISPLAY                    || ':0.0',
  displayOffsetX:    parseInt(process.env.DISPLAY_OFFSET_X, 10) || 0,
  displayOffsetY:    parseInt(process.env.DISPLAY_OFFSET_Y, 10) || 0,
};

if (!config.password) {
  console.warn('[config] WARNING: PASSWORD not set in .env — all login attempts will fail');
}

module.exports = config;
