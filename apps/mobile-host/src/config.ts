import { Platform } from 'react-native';

/**
 * Deployed server URL — when set, the app talks to production and works
 * from any network. Leave null for local development against `npm run dev:server`.
 */
export const PRODUCTION_SERVER_URL: string | null = 'https://needle-game-production.up.railway.app';

/**
 * Local development fallbacks:
 * - Android emulator reaches the host machine via 10.0.2.2
 * - On a real device, replace with your machine's LAN IP (e.g. http://192.168.1.20:3001)
 */
export const SERVER_URL =
  PRODUCTION_SERVER_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://localhost:3001');
