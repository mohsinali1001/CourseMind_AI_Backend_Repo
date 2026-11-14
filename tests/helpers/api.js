import request from 'supertest';
import { app } from '../../src/app.js';

export const BASE = '/api/v1';
export const api = request(app);
export const authHeader = (token) => ({ Authorization: `Bearer ${token}` });