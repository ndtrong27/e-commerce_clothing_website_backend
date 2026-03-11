import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import { register, login, logout, refresh, me } from '../src/controllers/authController';
import * as supabaseConfig from '../src/config/supabase';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';

jest.mock('bcrypt', () => ({
    hash: jest.fn(),
    compare: jest.fn(),
}));

jest.mock('jsonwebtoken', () => ({
    sign: jest.fn(),
    verify: jest.fn(),
}));

jest.mock('../src/config/supabase', () => ({
    supabase: {
        auth: {
            signUp: jest.fn(),
            signInWithPassword: jest.fn(),
            signOut: jest.fn(),
        },
        from: jest.fn(() => ({
            insert: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            single: jest.fn(),
            update: jest.fn().mockReturnThis(),
            delete: jest.fn().mockReturnThis(),
        }))
    }
}));

const mockSupabase = supabaseConfig.supabase as any;
const mockBcrypt = bcrypt as jest.Mocked<typeof bcrypt>;
const mockJwt = jwt as jest.Mocked<typeof jwt>;

const app = express();
app.use(express.json());
app.use(cookieParser());

// Mock auth middleware behavior for /me endpoint
app.use('/auth/me', (req: any, res, next) => {
    if (req.headers.authorization === 'Bearer valid_token') {
        req.user = { id: 'uuid-123', roles: ['customer'] };
    }
    next();
}, me);

app.post('/auth/register', register);
app.post('/auth/login', login);
app.post('/auth/logout', logout);
app.post('/auth/refresh', refresh);

describe('Auth Controller', () => {
    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('register', () => {
        it('should successfully register a user and return 201', async () => {
            const reqBody = { email: 'test@example.com', password: 'password123', full_name: 'Test User' };
            const mockUser = { id: 'uuid-123', email: reqBody.email };

            mockSupabase.auth.signUp.mockResolvedValue({ data: { user: mockUser }, error: null });

            const res = await request(app).post('/auth/register').send(reqBody);

            expect(res.status).toBe(201);
            expect(res.body.user.email).toBe(reqBody.email);
            expect(res.body.user.full_name).toBe(reqBody.full_name);
            expect(res.body.message).toBe('User registered successfully.');
            expect(mockSupabase.auth.signUp).toHaveBeenCalledWith({ email: reqBody.email, password: reqBody.password, options: { data: { full_name: reqBody.full_name } } });
        });

        it('should return 400 if user creation fails', async () => {
            mockSupabase.auth.signUp.mockResolvedValue({ data: { user: null }, error: { message: 'Email taken' } });

            const res = await request(app).post('/auth/register').send({ email: 'test@example.com', password: 'password123' });

            expect(res.status).toBe(400);
            expect(res.body.error.message).toBe('Email taken');
        });
    });

    describe('login', () => {
        it('should return 200 with tokens and user info on valid credentials', async () => {
            const reqBody = { email: 'test@example.com', password: 'password123' };
            const mockUser = { id: 'uuid-123', email: reqBody.email };

            mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { user: mockUser }, error: null });

            // Mock user roles selection
            mockSupabase.from.mockReturnValueOnce({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockResolvedValue({ data: [{ roles: { name: 'customer' } }], error: null })
            });

            mockJwt.sign.mockReturnValueOnce('mock_access_token' as never)
                .mockReturnValueOnce('mock_refresh_token' as never);

            mockBcrypt.hash.mockResolvedValue('hashed_refresh_token' as never);

            // Mock refresh token insert
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockResolvedValue({ error: null })
            });

            const res = await request(app).post('/auth/login').send(reqBody);

            expect(res.status).toBe(200);
            expect(res.body.access_token).toBe('mock_access_token');
            expect(res.body.user.roles).toContain('customer');
            expect(res.headers['set-cookie'][0]).toContain('refresh_token=mock_refresh_token');
            expect(mockSupabase.from).toHaveBeenCalledWith('refresh_tokens');
        });

        it('should return 401 on invalid credentials', async () => {
            mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { message: 'Invalid credentials' } });

            const res = await request(app).post('/auth/login').send({ email: 'test@example.com', password: 'wrong' });

            expect(res.status).toBe(401);
            expect(res.body.error.message).toBe('Invalid email or password');
        });
    });

    describe('logout', () => {
        it('should return 204, clear cookie and sign out of supabase auth', async () => {
            mockSupabase.auth.signOut.mockResolvedValue({ error: null });

            const res = await request(app)
                .post('/auth/logout')
                .set('Cookie', ['refresh_token=some_token']);

            expect(res.status).toBe(204);
            expect(mockSupabase.auth.signOut).toHaveBeenCalled();
            // express cookie-parser automatically formats the set-cookie header with an expired date to clear it
            expect(res.headers['set-cookie'][0]).toMatch(/refresh_token=;/);
        });
    });

    describe('refresh', () => {
        it('should return 200 with new access token if refresh token is valid', async () => {
            mockJwt.verify.mockReturnValue({ id: 'uuid-123' } as never);

            mockSupabase.from.mockReturnValue({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({ data: { id: 'uuid-123', email: 'test@test.com' }, error: null })
            });

            mockJwt.sign.mockReturnValue('new_access_token' as never);

            const res = await request(app)
                .post('/auth/refresh')
                .set('Cookie', ['refresh_token=valid_refresh_token']);

            expect(res.status).toBe(200);
            expect(res.body.access_token).toBe('new_access_token');
        });

        it('should return 401 if refresh token is missing', async () => {
            const res = await request(app).post('/auth/refresh');
            expect(res.status).toBe(401);
            expect(res.body.error.message).toBe('Refresh token missing');
        });

        it('should return 401 if refresh token is invalid', async () => {
            mockJwt.verify.mockImplementation(() => { throw new Error('Invalid token') });

            const res = await request(app)
                .post('/auth/refresh')
                .set('Cookie', ['refresh_token=invalid_refresh_token']);

            expect(res.status).toBe(401);
            expect(res.body.error.message).toBe('Invalid refresh token');
        });
    });

    describe('me', () => {
        it('should return 200 with user profile info and roles', async () => {
            mockSupabase.from.mockReturnValue({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({
                    data: { id: 'uuid-123', full_name: 'Test', email: 'test@example.com' },
                    error: null
                })
            });

            const res = await request(app)
                .get('/auth/me')
                .set('Authorization', 'Bearer valid_token');

            expect(res.status).toBe(200);
            expect(res.body.full_name).toBe('Test');
            expect(res.body.roles).toContain('customer');
        });

        it('should return 401 if user is not authenticated', async () => {
            const res = await request(app).get('/auth/me');
            expect(res.status).toBe(401);
            expect(res.body.error.message).toBe('Unauthorized');
        });
    });
});
