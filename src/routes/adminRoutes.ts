import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth';
import {
    getDashboardStats,
    getAllProductsAdmin,
    createProduct,
    updateProduct,
    deleteProduct,
    getAllOrders,
    updateOrderStatus,
    getAllUsers
} from '../controllers/adminController';

const router = Router();

// Apply admin protection to all routes
router.use(authenticate);
router.use(authorize(['admin']));

// Dashboard
router.get('/dashboard/stats', getDashboardStats);

// Products
router.get('/products', getAllProductsAdmin);
router.post('/products', createProduct);
router.patch('/products/:id', updateProduct);
router.delete('/products/:id', deleteProduct);

// Orders
router.get('/orders', getAllOrders);
router.patch('/orders/:id/status', updateOrderStatus);

// Users
router.get('/users', getAllUsers);

export default router;
