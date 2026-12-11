import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const publicDemo = process.env.VITE_DEMO_MODE === 'true' || process.env.GITHUB_ACTIONS === 'true' || process.env.VERCEL === '1' || process.env.NETLIFY === 'true';
export default defineConfig({ define: { __ROBOCAR_DEMO_MODE__: JSON.stringify(publicDemo) }, base: process.env.GITHUB_ACTIONS === 'true' ? '/ROBO-Remote-car/' : '/', plugins: [react()], server: { host: '0.0.0.0', port: 5173 } });
