import { Platform } from 'react-native';

/**
 * Socket.IO server address.
 * - Android emulator reaches the host machine via 10.0.2.2
 * - On a real device, replace with your machine's LAN IP (e.g. http://192.168.1.20:3001)
 */
export const SERVER_URL =
  Platform.OS === 'android' ? 'http://10.0.2.2:3001' : 'http://localhost:3001';
