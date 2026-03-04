import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/environment';
import { supabase } from '../config/supabase';

export interface AuthRequest extends Request {
    user?: {
        id: string;
        email: string;
        roles: string[];
    };
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        return res.status(401).json({
            error: {
                code: 'UNAUTHORIZED',
                message: 'Access token required'
            }
        });
    }

    const token = authHeader.split(' ')[1];

    try {
        const decoded = jwt.verify(token, config.auth.jwtSecret) as any;

        // Populate user data from DB to ensure it still exists and get roles
        const { data: userRoles, error } = await supabase
            .from('user_roles')
            .select('roles(name)')
            .eq('user_id', decoded.id);

        if (error) {
            throw error;
        }

        req.user = {
            id: decoded.id,
            email: decoded.email,
            roles: userRoles.map((ur: any) => ur.roles.name)
        };

        next();
    } catch (err) {
        return res.status(401).json({
            error: {
                code: 'TOKEN_INVALID',
                message: 'Invalid or expired token'
            }
        });
    }
};

export const authorize = (requiredRoles: string[]) => {
    return (req: AuthRequest, res: Response, next: NextFunction) => {
        if (!req.user) {
            return res.status(401).json({ error: { message: 'Unauthorized' } });
        }

        const hasRole = req.user.roles.some(role => requiredRoles.includes(role));
        if (!hasRole) {
            return res.status(403).json({
                error: {
                    code: 'FORBIDDEN',
                    message: 'Insufficient permissions'
                }
            });
        }

        next();
    };
};
