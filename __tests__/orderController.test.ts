import request from 'supertest';
import express from 'express';
import { createOrder, getUserOrders } from '../src/controllers/orderController';
import * as supabaseConfig from '../src/config/supabase';

// Mock Supabase
jest.mock('../src/config/supabase', () => ({
    supabase: {
        from: jest.fn(() => ({
            insert: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            eq: jest.fn().mockReturnThis(),
            order: jest.fn().mockReturnThis(),
            single: jest.fn(),
        }))
    }
}));

const mockSupabase = supabaseConfig.supabase as any;

const app = express();
app.use(express.json());

// Routes mimicking orderRoutes
app.post('/orders', createOrder);
app.get('/orders/:user_id', getUserOrders);

describe('Order Controller', () => {
    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('createOrder', () => {
        const reqBody = {
            user_id: 'user-123',
            total_amount: 100.50,
            shipping_address: '123 Fake St',
            items: [
                { product_id: 'prod-1', quantity: 2, price: 25.25 },
                { product_id: 'prod-2', quantity: 1, price: 50.00 }
            ]
        };

        it('should successfully create order and order items, returning 201', async () => {
            // Mock Order Insert
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockReturnThis(),
                select: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({
                    data: { id: 'order-123', user_id: 'user-123', status: 'pending' },
                    error: null
                })
            });

            // Mock Order Items Insert
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockResolvedValue({ error: null })
            });

            const res = await request(app).post('/orders').send(reqBody);

            expect(res.status).toBe(201);
            expect(res.body.message).toBe('Order created successfully');
            expect(res.body.order.id).toBe('order-123');
        });

        it('should return 500 if order insertion fails', async () => {
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockReturnThis(),
                select: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({
                    data: null,
                    error: { message: 'Order DB Error' }
                })
            });

            const res = await request(app).post('/orders').send(reqBody);

            expect(res.status).toBe(500);
            expect(res.body.error).toBe('Order DB Error');
        });

        it('should return 500 if order items insertion fails', async () => {
            // Mock Order Insert (Success)
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockReturnThis(),
                select: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({
                    data: { id: 'order-123' },
                    error: null
                })
            });

            // Mock Order Items Insert (Failure)
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockResolvedValue({ error: { message: 'Order Items DB Error' } })
            });

            const res = await request(app).post('/orders').send(reqBody);

            expect(res.status).toBe(500);
            expect(res.body.error).toBe('Order Items DB Error');
        });
    });

    describe('getUserOrders', () => {
        it('should return 200 and list of user orders', async () => {
            const mockOrders = [
                { id: 'order-1', total_amount: 100, order_items: [] },
                { id: 'order-2', total_amount: 50, order_items: [] }
            ];

            mockSupabase.from.mockReturnValue({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                order: jest.fn().mockResolvedValue({ data: mockOrders, error: null })
            });

            const res = await request(app).get('/orders/user-123');

            expect(res.status).toBe(200);
            expect(res.body).toEqual(mockOrders);
        });

        it('should return 500 on database error', async () => {
            mockSupabase.from.mockReturnValue({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                order: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB Error' } })
            });

            const res = await request(app).get('/orders/user-123');

            expect(res.status).toBe(500);
            expect(res.body.error).toBe('DB Error');
        });
    });
});
