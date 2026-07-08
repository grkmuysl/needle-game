const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const monorepoRoot = path.resolve(__dirname, '../..');

/**
 * Monorepo-aware Metro config: watch the shared package so
 * `@needle/shared` TypeScript source is bundled directly.
 */
const config = {
  watchFolders: [path.resolve(monorepoRoot, 'packages/shared-types')],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
