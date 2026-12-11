import { io } from 'socket.io-client';
const demoMode = __ROBOCAR_DEMO_MODE__;
const url = import.meta.env.VITE_GATEWAY_URL || `http://${window.location.hostname}:3001`;
export const socket = io(url, { autoConnect: !demoMode, transports: ['websocket'] });
