// src/realtime.ts
import { EventEmitter } from 'node:events';

export const bus = new EventEmitter();
// don’t warn if many dashboards are open:
bus.setMaxListeners(0);

// Helper to make a channel name for one shortCode
export const channel = (shortCode: string) => `link:${shortCode}`;
