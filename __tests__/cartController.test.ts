import request from 'supertest';
import express from 'express';
import { getCart, addToCart, updateCartItem, removeFromCart, clearCart } from '../src/controllers/cartController';
import * as supabaseConfig from '../src/config/supabase';

// Mock Supabase
jest.mock('../src/config/supabase', () => ({
    supabase: {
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

const app = express();
app.use(express.json());

// Routes mimicking cartRoutes
app.get('/cart/:userId', getCart);
app.post('/cart', addToCart);
app.put('/cart', updateCartItem);
app.delete('/cart/:userId/:productId', removeFromCart);
app.delete('/cart/:userId', clearCart);

describe('Cart Controller', () => {
    afterEach(() => {
        jest.clearAllMocks();
    });

    describe('getCart', () => {
        it('should return 200 and formatted cart items for a user', async () => {
            const mockDbData = [
                {
                    quantity: 2,
                    product: { id: 'prod-1', name: 'T-Shirt', price: 20 }
                },
                {
                    quantity: 1,
                    product: { id: 'prod-2', name: 'Jeans', price: 50 }
                }
            ];

            mockSupabase.from.mockReturnValue({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockResolvedValue({ data: mockDbData, error: null })
            });

            const res = await request(app).get('/cart/user-123');

            expect(res.status).toBe(200);
            expect(res.body).toEqual([
                { id: 'prod-1', name: 'T-Shirt', price: 20, quantity: 2 },
                { id: 'prod-2', name: 'Jeans', price: 50, quantity: 1 }
            ]);
        });

        it('should return 500 on database error', async () => {
            mockSupabase.from.mockReturnValue({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB Error' } })
            });

            const res = await request(app).get('/cart/user-123');
            expect(res.status).toBe(500);
            expect(res.body.error).toBe('DB Error');
        });
    });

    describe('addToCart', () => {
        it('should update quantity if item already exists in cart', async () => {
            const reqBody = { userId: 'user-123', productId: 'prod-1', quantity: 2 };

            // Mock existing item check
            mockSupabase.from.mockReturnValueOnce({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({ data: { id: 'cart-item-1', quantity: 1 }, error: null })
            });

            // Mock update
            mockSupabase.from.mockReturnValueOnce({
                update: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                select: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({ data: { id: 'cart-item-1', quantity: 3 }, error: null })
            });

            const res = await request(app).post('/cart').send(reqBody);

            expect(res.status).toBe(200);
            expect(res.body.quantity).toBe(3);
        });

        it('should insert new item if it does not exist in cart', async () => {
            const reqBody = { userId: 'user-123', productId: 'prod-2', quantity: 1 };

            // Mock existing item check (returns null)
            mockSupabase.from.mockReturnValueOnce({
                select: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({ data: null, error: null })
            });

            // Mock insert
            mockSupabase.from.mockReturnValueOnce({
                insert: jest.fn().mockReturnThis(),
                select: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({
                    data: { id: 'cart-item-2', user_id: 'user-123', product_id: 'prod-2', quantity: 1 },
                    error: null
                })
            });

            const res = await request(app).post('/cart').send(reqBody);

            expect(res.status).toBe(201);
            expect(res.body.product_id).toBe('prod-2');
            expect(res.body.quantity).toBe(1);
        });
    });

    describe('updateCartItem', () => {
        it('should update cart item quantity and return 200', async () => {
            mockSupabase.from.mockReturnValue({
                update: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
                select: jest.fn().mockReturnThis(),
                single: jest.fn().mockResolvedValue({ data: { quantity: 5 }, error: null })
            });

            const res = await request(app).put('/cart').send({ userId: 'user-123', productId: 'prod-1', quantity: 5 });

            expect(res.status).toBe(200);
            expect(res.body.quantity).toBe(5);
        });
    });

    describe('removeFromCart', () => {
        it('should delete item and return 200', async () => {
            mockSupabase.from.mockReturnValue({
                delete: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
            });

            const res = await request(app).delete('/cart/user-123/prod-1');

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Item removed');
        });
    });

    describe('clearCart', () => {
        it('should clear all items for user and return 200', async () => {
            mockSupabase.from.mockReturnValue({
                delete: jest.fn().mockReturnThis(),
                eq: jest.fn().mockReturnThis(),
            });

            const res = await request(app).delete('/cart/user-123');

            expect(res.status).toBe(200);
            expect(res.body.message).toBe('Cart cleared');
        });
    });
});
