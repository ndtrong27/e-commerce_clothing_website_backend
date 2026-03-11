import { Request, Response } from 'express';
import { supabase } from '../config/supabase';

// Dashboard Stats
export const getDashboardStats = async (req: Request, res: Response) => {
    try {
        const [
            { count: totalProducts },
            { count: totalOrders },
            { data: salesData },
            { count: totalUsers }
        ] = await Promise.all([
            supabase.from('products').select('*', { count: 'exact', head: true }),
            supabase.from('orders').select('*', { count: 'exact', head: true }),
            supabase.from('orders').select('total_amount'),
            supabase.from('profiles').select('*', { count: 'exact', head: true })
        ]);

        const totalSales = salesData?.reduce((acc, order) => acc + (Number(order.total_amount) || 0), 0) || 0;

        const { data: recentOrders, error: recentOrdersError } = await supabase
            .from('orders')
            .select(`
                id,
                total_amount,
                status,
                created_at,
                profiles (full_name)
            `)
            .order('created_at', { ascending: false })
            .limit(5);

        if (recentOrdersError) throw recentOrdersError;

        res.status(200).json({
            total_sales: totalSales,
            total_orders: totalOrders || 0,
            total_products: totalProducts || 0,
            total_users: totalUsers || 0,
            recent_orders: recentOrders.map((o: any) => ({
                id: o.id,
                user_name: o.profiles?.full_name || 'N/A',
                total_amount: o.total_amount,
                status: o.status,
                created_at: o.created_at
            }))
        });
    } catch (error: any) {
        res.status(500).json({ error: { message: error.message } });
    }
};

// Product Management
export const getAllProductsAdmin = async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const start = (page - 1) * limit;

    try {
        let query = supabase
            .from('products')
            .select('*', { count: 'exact' });

        if (req.query.search) {
            query = query.ilike('name', `%${req.query.search}%`);
        }
        if (req.query.category) {
            query = query.eq('category', req.query.category);
        }

        const { data, count, error } = await query
            .range(start, start + limit - 1)
            .order('created_at', { ascending: false });

        if (error) throw error;

        res.status(200).json({
            data,
            meta: {
                total: count,
                page,
                limit
            }
        });
    } catch (error: any) {
        res.status(500).json({ error: { message: error.message } });
    }
};

export const createProduct = async (req: Request, res: Response) => {
    try {
        const { data, error } = await supabase
            .from('products')
            .insert([req.body])
            .select()
            .single();

        if (error) throw error;
        res.status(201).json(data);
    } catch (error: any) {
        res.status(400).json({ error: { message: error.message } });
    }
};

export const updateProduct = async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
        const { data, error } = await supabase
            .from('products')
            .update(req.body)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: { message: 'Product not found' } });

        res.status(200).json(data);
    } catch (error: any) {
        res.status(400).json({ error: { message: error.message } });
    }
};

export const deleteProduct = async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
        const { error } = await supabase
            .from('products')
            .delete()
            .eq('id', id);

        if (error) throw error;
        res.status(204).send();
    } catch (error: any) {
        res.status(500).json({ error: { message: error.message } });
    }
};

// Order Management
export const getAllOrders = async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const start = (page - 1) * limit;

    try {
        let query = supabase
            .from('orders')
            .select('*, profiles(email)', { count: 'exact' });

        if (req.query.status) {
            query = query.eq('status', req.query.status);
        }

        const { data, count, error } = await query
            .range(start, start + limit - 1)
            .order('created_at', { ascending: false });

        if (error) throw error;

        res.status(200).json({
            data: data.map((o: any) => ({
                ...o,
                user_email: o.profiles?.email
            })),
            meta: {
                total: count,
                page,
                limit
            }
        });
    } catch (error: any) {
        res.status(500).json({ error: { message: error.message } });
    }
};

export const updateOrderStatus = async (req: Request, res: Response) => {
    const { id } = req.params;
    const { status } = req.body;

    try {
        const { data, error } = await supabase
            .from('orders')
            .update({ status })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        if (!data) return res.status(404).json({ error: { message: 'Order not found' } });

        res.status(200).json(data);
    } catch (error: any) {
        res.status(400).json({ error: { message: error.message } });
    }
};

// User Management
export const getAllUsers = async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const start = (page - 1) * limit;

    try {
        const { data: profiles, count, error: profilesError } = await supabase
            .from('profiles')
            .select('*', { count: 'exact' })
            .range(start, start + limit - 1)
            .order('created_at', { ascending: false });

        if (profilesError) throw profilesError;

        // Fetch user roles separately as there is no direct FK between profiles and user_roles
        const userIds = profiles.map(p => p.id);
        let userRolesMap: Record<string, string[]> = {};

        if (userIds.length > 0) {
            const { data: userRoles, error: rolesError } = await supabase
                .from('user_roles')
                .select('user_id, roles(name)')
                .in('user_id', userIds);

            if (rolesError) throw rolesError;

            // Map roles to user IDs
            userRoles?.forEach((ur: any) => {
                if (!userRolesMap[ur.user_id]) {
                    userRolesMap[ur.user_id] = [];
                }
                if (ur.roles?.name) {
                    userRolesMap[ur.user_id].push(ur.roles.name);
                }
            });
        }

        res.status(200).json({
            data: profiles.map((u: any) => ({
                id: u.id,
                email: u.email,
                full_name: u.full_name,
                roles: userRolesMap[u.id] || [],
                created_at: u.created_at
            })),
            meta: {
                total: count,
                page,
                limit
            }
        });
    } catch (error: any) {
        res.status(500).json({ error: { message: error.message } });
    }
};
