import { io } from 'socket.io-client';
const demoMode = import.meta.env.VITE_DEMO_MODE === 'true';
const url = import.meta.env.VITE_GATEWAY_URL || `http://${window.location.hostname}:3001`;
export const socket = io(url, { autoConnect: !demoMode, transports: ['websocket'] });
