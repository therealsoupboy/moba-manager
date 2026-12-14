import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the built files also work when wrapped for desktop (Electron/Tauri) later.
export default defineConfig({ plugins: [react()], base: './' });
